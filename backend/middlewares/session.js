const { randomBytes, createHmac } = require('node:crypto');
const jwt = require('jsonwebtoken');
const passwords = require('../services/passwords');
const factor = require('../services/factor');
const pool = require('../db/pool');

const key = process.env.JWT_SECRET;
if (!key || key.length < 32 || key === 'your_jwt_secret') {
    throw new Error('Configura JWT_SECRET con un secreto aleatorio de al menos 32 caracteres');
}
const production = process.env.NODE_ENV === 'production';
if (production && (!process.env.FRONTEND_URL || !process.env.ADMIN_FRONTEND_URL)) {
    throw new Error('Faltan los orígenes de las aplicaciones');
}
const apps = {
    admin: process.env.ADMIN_FRONTEND_URL || 'http://localhost:4300',
    tienda: process.env.FRONTEND_URL || 'http://localhost:4400'
};
const origins = Object.values(apps);
if (new Set(origins).size !== 2 || origins.some(url =>
    new URL(url).origin !== url || (production && !url.startsWith('https://')))) {
    throw new Error('Configura dos orígenes distintos, HTTPS en producción, sin barra final');
}

const minute = 60000;
const sessions = new Map();
const challenges = new Map();
const counters = new Map();
const randomId = () => randomBytes(32).toString('hex');
const digest = value => createHmac('sha256', key).update(value).digest('hex');
const audience = origin => Object.keys(apps).find(name => apps[name] === origin);
const cookieName = (app, type) => (production ? '__Host-' : '') + 'mf_' + app + '_' + type;
const options = { httpOnly: true, sameSite: 'strict', secure: production, path: '/' };

function readCookie(req, name) {
    const item = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(name + '='));
    return item && item.slice(name.length + 1);
}

const live = new Map();
function disconnect(id) {
    const sockets = live.get(id);
    live.delete(id);
    if (sockets) for (const close of sockets) close();
}
const testing = process.env.NODE_ENV === 'test';
const url = testing ? process.env.QA_REDIS_URL : process.env.REDIS_URL;
const namespace = testing ? 'test-' + (process.env.QA_REDIS_NAMESPACE || randomId()) :
    (process.env.REDIS_NAMESPACE || process.env.NODE_ENV || 'development');
const shared = require('../services/sharedState')(url, namespace, disconnect);
async function save(state) {
    if (shared) await shared.save(state.sid, state);
}
function connections(id) {
    if (!live.has(id)) live.set(id, new Set());
    return live.get(id);
}
function challengeId(req,name) {
    const token = readCookie(req,name);
    return token && digest('challenge:' + token);
}
function removeChallenge(id) {
    if (!shared) return challenges.delete(id);
    return shared.remove(id);
}
function drop(id) {
    disconnect(id);
    if (shared) return shared.remove(id);
    sessions.delete(id);
}

function sweep() {
    const now = Date.now();
    for (const store of [sessions, challenges, counters]) {
        for (const [id, item] of store) {
            if (item.expires <= now || item.idleUntil <= now) {
                if (store === sessions) drop(id);
                else store.delete(id);
            }
        }
    }
}
setInterval(sweep, minute).unref();

function limit(id, maximum, duration) {
    if (shared) return shared.limit(id, maximum, duration);
    let entry = counters.get(id);
    if (!entry || entry.expires <= Date.now()) {
        if (counters.size >= 20000) return false;
        entry = { count: 0, expires: Date.now() + duration };
        counters.set(id, entry);
    }
    return ++entry.count <= maximum;
}

function resetLimit(id) {
    return shared ? shared.reset(id) : counters.delete(id);
}

function browserSession(req, res, next) {
    req.audience = audience(req.get('origin'));
    // Una cabecera no simple obliga al navegador a comprobar CORS antes de escribir.
    if (req.method !== 'GET' && req.method !== 'HEAD' &&
        (!req.audience || req.get('X-MindFest') !== req.audience)) {
        return res.status(403).json({ error: 'Origen no autorizado' });
    }
    res.set('Cache-Control', 'no-store');
    next();
}

async function account(field, value, app) {
    const clause = field === 'id' ? 'u.usuarioid = $1' : 'lower(u.email) = lower($1)';
    const { rows } = await pool.query(`
        SELECT u.usuarioid, u.email, u.nombres, u.apellidos, u.password, u.tipo_usuario,
               u.two_factor_enabled, u.two_factor_secret, e.empleadoid, r.nombre AS rol
        FROM usuario u
        LEFT JOIN rol_usuario ru ON ru.usuarioid = u.usuarioid
        LEFT JOIN rol r ON r.rolid = ru.rolid
        LEFT JOIN empleado e ON e.usuarioid = u.usuarioid
        WHERE ${clause} AND u.estado = 'Activo'
          AND (e.empleadoid IS NULL OR e.estado_empleado = 'Activo')`, [value]);
    if (rows.length !== 1) return null;
    const user = rows[0];
    if (!user.rol && user.tipo_usuario === 'Cliente') user.rol = 'Cliente';
    const allowed = app === 'admin' ? ['Admin', 'Encargado de Compras'] : ['Cliente'];
    return allowed.includes(user.rol) ? user : null;
}

function version(user) {
    return digest(JSON.stringify([user.usuarioid, user.email, user.password, user.rol,
        user.two_factor_enabled, user.two_factor_secret]));
}

function profile(user) {
    const { usuarioid, email, nombres, apellidos, rol, empleadoid, tipo_usuario } = user;
    return { ...(factor.mandatory(user) && !user.two_factor_enabled ? { requiresEnrollment:true } : {}), id: usuarioid, sub: usuarioid, usuarioid, email, nombres, apellidos, rol, empleadoid, tipo_usuario };
}

function currentId(req, app) {
    try {
        const token = readCookie(req, cookieName(app, 'session'));
        if (!token) return null;
        return jwt.verify(token, key, { algorithms: ['HS256'], issuer: 'mindfest', audience: app }).jti;
    } catch { return null; }
}

function revokeUser(id, except) {
    if (shared) return shared.revoke(id, except?.sid);
    for (const store of [sessions, challenges]) {
        for (const [sid, item] of store) {
            if (item.userId !== id || item === except) continue;
            if (store === sessions) drop(sid);
            else store.delete(sid);
        }
    }
}

async function current(req, touch = true) {
    const app = audience(req.headers.origin);
    if (!app) return null;
    const id = currentId(req, app);
    const idle = (app === 'admin' ? 30 : 120) * minute;
    const state = shared ? await shared.read(id, touch ? idle : 0) : sessions.get(id);
    if (!state?.deviceId || state.app !== app || state.expires <= Date.now() ||
        (!shared && state.idleUntil <= Date.now())) return null;
    const user = await account('id', state.userId, app);
    if (!user || version(user) !== state.version || !(shared ? await shared.exists(id) : sessions.has(id))) {
        await drop(id);
        return null;
    }
    if (touch) state.idleUntil = Date.now() + idle;
    if (state.setup?.expires <= Date.now()) {
        delete state.setup;
        await save(state);
    }
    state.twoFactor = Boolean(user.two_factor_enabled);
    return { user: profile(user), state, id };
}

async function start(req, res, user) {
    const app = req.audience;
    if (sessions.size >= 10000) return throttled(res);
    const ttl = (app === 'admin' ? 8 : 24) * 60 * minute;
    const id = randomId();
    await drop(currentId(req, app));
    const token = jwt.sign({}, key, {
        algorithm: 'HS256', issuer: 'mindfest', audience: app, jwtid: id, expiresIn: ttl / 1000
    });
    const state = {
        sid: id, deviceId: randomId(), createdAt: Date.now(),
        agent: (req.headers['user-agent'] || 'Navegador').slice(0,160),
        app, userId: user.usuarioid, role: user.rol, version: version(user),
        expires: Date.now() + ttl, idleUntil: Date.now() + (app === 'admin' ? 30 : 120) * minute
    };
    if (shared) await shared.put(id, state);
    else sessions.set(id, state);
    res.cookie(cookieName(app, 'session'), token, { ...options, maxAge: ttl });
    req.user = profile(user);
    require('../services/securityMonitor').info(app==='admin' ? 'admin_login_ok' : 'store_login_ok');
    return res.json({ success: true, usuario: req.user });
}

// Solo crear el hash de comparación si se consulta una cuenta inexistente.
let dummy;
function dummyHash() {
    dummy ??= passwords.hash(randomId()).catch(err => {
        dummy = undefined;
        throw err;
    });
    return dummy;
}

async function finishLogin(req,res,user,upgrade,method) {
    if (upgrade) {
        const result = await pool.query(
            'UPDATE usuario SET password=$1 WHERE usuarioid=$2 AND password=$3 AND two_factor_enabled IS NOT DISTINCT FROM $4 AND two_factor_secret IS NOT DISTINCT FROM $5',
            [upgrade,user.usuarioid,user.password,user.two_factor_enabled,user.two_factor_secret]);
        if (!result.rowCount) return invalid(res);
        user.password = upgrade;
        await revokeUser(user.usuarioid);
    }
    if (method === 'recovery') require('../services/securityNotice')(user,'Se utilizó un código de recuperación');
    return start(req,res,user);
}

const handler = fn => (req,res,next) => fn(req,res).catch(next);
async function devices(req,res) {
    const items = [];
    for (const [,state] of shared ? await shared.list(req.user.id) : sessions) {
        if (state.userId !== req.user.id || state.expires <= Date.now() || (!shared && state.idleUntil <= Date.now())) continue;
        items.push({ id:state.deviceId, current:state.sid === req.sessionState.sid, createdAt:state.createdAt, agent:state.agent });
    }
    res.json(items);
}

async function removeDevice(req,res) {
    for (const [id,state] of shared ? await shared.list(req.user.id) : sessions) {
        if (state.userId === req.user.id && state.sid !== req.sessionState.sid && state.deviceId === req.params.device) {
            await drop(id);
            return res.sendStatus(204);
        }
    }
    res.sendStatus(404);
}
const invalid = res => res.status(401).json({ error: 'Credenciales inválidas' });
const throttled = res => res.status(429).json({ error: 'Espera unos minutos antes de volver a intentarlo' });

// El segundo paso terminó. No invalidar la cookie de una sesión ya iniciada.
async function closeChallenge(res, name, id, limited = false) {
    if (id) await removeChallenge(id);
    res.clearCookie(name, options);
    return res.status(limited ? 429 : 401).json({
        restartLogin: true,
        error: limited ? 'Espera unos minutos antes de volver a intentarlo' : 'Credenciales inválidas'
    });
}

function login(app) {
    return async (req, res, next) => {
        try {
            if (req.audience !== app) return invalid(res);
            const { email, password, twoFactorCode } = req.body || {};
            const name = cookieName(app, 'challenge');
            if (!await limit('ip:' + req.ip, 60, 15 * minute)) return throttled(res);
            if (twoFactorCode !== undefined) {
                const id = challengeId(req, name);
                const challenge = shared ? await shared.read(id) : challenges.get(id);
                if (!challenge || challenge.deviceId || challenge.app !== app) return closeChallenge(res,name);
                if (challenge.busy) return invalid(res);
                if (challenge.expires <= Date.now()) return await closeChallenge(res,name,id);
                if (shared) {
                    challenge.busy = true;
                    try { await shared.save(id, challenge); }
                    catch (err) { if (err.status === 409) return invalid(res); throw err; }
                } else challenges.delete(id);
                const user = await account('id', challenge.userId, app);
                if (challenge.expires <= Date.now() || !user || challenge.version !== version(user) || !user.two_factor_enabled) {
                    return await closeChallenge(res,name,id);
                }
                if (!await limit('login-factor:' + user.usuarioid, 10, 5 * minute)) {
                    return await closeChallenge(res,name,id,true);
                }
                const method = await factor.consume(user,twoFactorCode);
                if (challenge.expires <= Date.now()) return await closeChallenge(res,name,id);
                if (!method) {
                    if (++challenge.attempts >= 5) return await closeChallenge(res,name,id);
                    challenge.busy = false;
                    if (shared) await shared.save(id, challenge);
                    else challenges.set(id, challenge);
                    return invalid(res);
                }
                if (shared) await shared.remove(id);
                res.clearCookie(name, options);
                return await finishLogin(req,res,user,challenge.upgrade,method);
            }

            if (typeof email !== 'string' || email.length > 100 || typeof password !== 'string' ||
                !password || password.length > 1024) return invalid(res);
            const normalized = email.trim().toLowerCase();
            const bucket = 'login:' + app + ':' + digest(normalized);
            if (!await limit(bucket, 5, 15 * minute)) return throttled(res);
            const user = await account('email', normalized, app);
            const matches = await passwords.verify(password, user?.password || await dummyHash());
            if (!matches || !user?.password) return invalid(res);
            await resetLimit(bucket);
            await removeChallenge(challengeId(req, name));
            const upgrade = passwords.legacy(user.password) ? await passwords.hash(password) : null;
            if (!user.two_factor_enabled) return await finishLogin(req,res,user,upgrade);
            if (challenges.size >= 5000) return throttled(res);
            const token = randomId();
            const id = digest('challenge:' + token);
            const ttl = 5 * minute;
            const pending = { app, upgrade, userId: user.usuarioid, version: version(user), attempts: 0, expires: Date.now() + ttl };
            if (shared) await shared.put(id, pending);
            else challenges.set(id, pending);
            res.cookie(name, token, { ...options, maxAge: ttl });
            return res.json({ requiresTwoFactor: true });
        } catch (err) { next(err); }
    };
}

async function logout(req, res) {
    const app = req.audience;
    const id = currentId(req, app);
    const state = shared ? await shared.read(id) : sessions.get(id);
    if (state) req.user = { id: state.userId, rol: state.role };
    await drop(id);
    await removeChallenge(challengeId(req, cookieName(app, 'challenge')));
    for (const type of ['session', 'challenge']) res.clearCookie(cookieName(app, type), options);
    res.sendStatus(204);
}

module.exports = { shared, save, live, connections, devices:handler(devices), removeDevice:handler(removeDevice),
    login, current, browserSession, logout:handler(logout), origins, limit, resetLimit, throttled, revokeUser, account, version, start, digest };
