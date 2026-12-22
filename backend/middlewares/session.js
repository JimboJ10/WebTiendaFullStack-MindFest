const { randomBytes, createHmac } = require('node:crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt-nodejs');
const pool = require('../db/pool');
const { verifyTwoFactorCode } = require('../utils/twoFactorUtils');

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

// Registro local de revocación. Un reinicio cierra las sesiones de esta instancia.
function drop(id) {
    const state = sessions.get(id);
    sessions.delete(id);
    if (state) for (const close of state.connections) close();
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
    let entry = counters.get(id);
    if (!entry || entry.expires <= Date.now()) {
        if (counters.size >= 20000) return false;
        entry = { count: 0, expires: Date.now() + duration };
        counters.set(id, entry);
    }
    return ++entry.count <= maximum;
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
    return { id: usuarioid, sub: usuarioid, usuarioid, email, nombres, apellidos, rol, empleadoid, tipo_usuario };
}

function currentId(req, app) {
    try {
        const token = readCookie(req, cookieName(app, 'session'));
        if (!token) return null;
        return jwt.verify(token, key, { algorithms: ['HS256'], issuer: 'mindfest', audience: app }).jti;
    } catch { return null; }
}

function revokeUser(id, except) {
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
    const state = sessions.get(id);
    if (!state || state.app !== app || state.expires <= Date.now() || state.idleUntil <= Date.now()) return null;
    const user = await account('id', state.userId, app);
    if (!user || version(user) !== state.version || !sessions.has(id)) {
        drop(id);
        return null;
    }
    if (touch) state.idleUntil = Date.now() + (app === 'admin' ? 30 : 120) * minute;
    return { user: profile(user), state, id };
}

function start(req, res, user) {
    const app = req.audience;
    if (sessions.size >= 10000) return throttled(res);
    const ttl = (app === 'admin' ? 8 : 24) * 60 * minute;
    const id = randomId();
    drop(currentId(req, app));
    const token = jwt.sign({}, key, {
        algorithm: 'HS256', issuer: 'mindfest', audience: app, jwtid: id, expiresIn: ttl / 1000
    });
    sessions.set(id, {
        connections: new Set(),
        app, userId: user.usuarioid, role: user.rol, version: version(user),
        expires: Date.now() + ttl, idleUntil: Date.now() + (app === 'admin' ? 30 : 120) * minute
    });
    res.cookie(cookieName(app, 'session'), token, { ...options, maxAge: ttl });
    req.user = profile(user);
    return res.json({ success: true, usuario: req.user });
}

const dummy = bcrypt.hashSync(randomId(), bcrypt.genSaltSync(10));
const invalid = res => res.status(401).json({ error: 'Credenciales inválidas' });
const throttled = res => res.status(429).json({ error: 'Espera unos minutos antes de volver a intentarlo' });

function login(app) {
    return async (req, res, next) => {
        try {
            if (req.audience !== app) return invalid(res);
            const { email, password, twoFactorCode } = req.body || {};
            const name = cookieName(app, 'challenge');
            if (!limit('ip:' + req.ip, 60, 15 * minute)) return throttled(res);
            if (twoFactorCode !== undefined) {
                const id = readCookie(req, name);
                const challenge = challenges.get(id);
                if (!challenge || challenge.app !== app || challenge.expires <= Date.now()) return invalid(res);
                // Consumir antes del await para impedir dos canjes simultáneos.
                challenges.delete(id);
                const user = await account('id', challenge.userId, app);
                if (challenge.expires <= Date.now() || !user || challenge.version !== version(user) || !user.two_factor_enabled) return invalid(res);
                if (typeof twoFactorCode !== 'string' || !/^\d{6}$/.test(twoFactorCode) ||
                    !verifyTwoFactorCode({ base32: user.two_factor_secret }, twoFactorCode)) {
                    if (++challenge.attempts < 5) challenges.set(id, challenge);
                    return invalid(res);
                }
                res.clearCookie(name, options);
                return start(req, res, user);
            }

            if (typeof email !== 'string' || email.length > 100 || typeof password !== 'string' ||
                !password || password.length > 1024) return invalid(res);
            const normalized = email.trim().toLowerCase();
            const bucket = 'login:' + app + ':' + digest(normalized);
            if (!limit(bucket, 5, 15 * minute)) return throttled(res);
            const user = await account('email', normalized, app);
            const matches = await new Promise((resolve, reject) =>
                bcrypt.compare(password, user?.password || dummy, (err, ok) => err ? reject(err) : resolve(ok)));
            if (!matches || !user?.password) return invalid(res);
            counters.delete(bucket);
            challenges.delete(readCookie(req, name));
            if (!user.two_factor_enabled) return start(req, res, user);
            if (challenges.size >= 5000) return throttled(res);
            const id = randomId();
            const ttl = 5 * minute;
            challenges.set(id, { app, userId: user.usuarioid, version: version(user), attempts: 0, expires: Date.now() + ttl });
            res.cookie(name, id, { ...options, maxAge: ttl });
            return res.json({ requiresTwoFactor: true });
        } catch (err) { next(err); }
    };
}

function logout(req, res) {
    const app = req.audience;
    const id = currentId(req, app);
    const state = sessions.get(id);
    if (state) req.user = { id: state.userId, rol: state.role };
    drop(id);
    challenges.delete(readCookie(req, cookieName(app, 'challenge')));
    for (const type of ['session', 'challenge']) res.clearCookie(cookieName(app, type), options);
    res.sendStatus(204);
}

module.exports = { login, current, browserSession, logout, origins, limit, throttled, revokeUser, account, version, start, digest };
