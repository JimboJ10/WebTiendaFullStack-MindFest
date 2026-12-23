const jwt = require('jsonwebtoken');
const { randomUUID } = require('node:crypto');
const { account, version, digest, limit, resetLimit, throttled } = require('./session');
const passwords = require('../services/passwords');
const factor = require('../services/factor');
const { report } = require('../services/securityMonitor');
const notify = require('../services/securityNotice');

const secret = process.env.JWT_SECRET;
const issuer = 'mindfest-confirmation';
const binding = req => digest(JSON.stringify([req.sessionState.sid, req.sessionState.version]));
// Solo se correlacionan identificadores generados aquí o ya verificados.
function trace(req, stage, id, action) {
    req.adminTrace = {
        stage, action,
        operationId: id ? digest('audit-confirmation:' + id).slice(0,32) : undefined
    };
}
const expired = res => res.status(409).json({ error:'Confirmación vencida o utilizada. Repite la operación.' });

function token(kind, session, operation, id, seconds) {
    return jwt.sign({ session, operation }, secret, {
        algorithm:'HS256', issuer, audience:kind, jwtid:id, expiresIn:seconds
    });
}

function read(value, kind, session) {
    if (typeof value !== 'string' || value.length > 1500) return null;
    try {
        const claims = jwt.verify(value, secret, { algorithms:['HS256'], issuer, audience:kind });
        return claims.session === session ? claims : null;
    } catch { return null; }
}

// Se ejecuta después del control de rol y antes de cualquier escritura.
function sensitive(action, allowOwnProfile = false) {
    return async function requireConfirmation(req,res,next) {
        if (allowOwnProfile && req.audience === 'tienda' && req.user.rol === 'Cliente') return next();
        if (req.audience !== 'admin') return res.sendStatus(403);
        try {
            const session = binding(req);
            const cover = req.cover ? digest(req.cover) : null;
            const operation = digest(JSON.stringify([req.method, req.originalUrl, req.body, cover, action]));
            const proof = req.get('X-MindFest-Confirmation');
            if (!proof) {
                const id = req.params.id ?? req.params.ventaid ?? req.params.politicaid;
                const challengeId = randomUUID();
                trace(req, 'challenge', challengeId, action);
                return res.status(428).json({
                    code:'CONFIRM_ADMIN', action,
                    resource: /^\d{1,15}$/.test(id) ? id : undefined,
                    twoFactor: Boolean(req.sessionState.twoFactor),
                    challenge: token('request', session, operation, challengeId, 180)
                });
            }
            const claims = read(proof,'approval',session);
            trace(req, 'authorization', claims?.jti, action);
            if (!claims || claims.operation !== operation ||
                !await limit('approved:' + claims.jti, 1, 240000)) return expired(res);
            req.adminTrace.stage = 'execution';
            next();
        } catch (err) { next(err); }
    };
}

async function confirm(req,res,next) {
    try {
        const { challenge, password, code } = req.body || {};
        const session = binding(req);
        const claims = read(challenge,'request',session);
        trace(req, 'confirmation', claims?.jti);
        if (!claims) return expired(res);
        const bucket = 'reauth:' + req.user.id;
        if (!await limit('attempt:' + claims.jti, 5, 180000) ||
            !await limit(bucket, 10, 5 * 60000)) return throttled(res);
        const user = await account('id',req.user.id,'admin');
        if (!user || version(user) !== req.sessionState.version) return expired(res);
        const valid = typeof password === 'string' && password.length > 0 && password.length <= 1024 &&
            await passwords.verify(password,user.password);
        const method = valid && user.two_factor_enabled ? await factor.consume(user, code) : false;
        if (!valid || (user.two_factor_enabled && !method)) {
            report('confirmation_failed', 5);
            return res.status(403).json({ error:'Revisa la contraseña y, si corresponde, usa un código nuevo.' });
        }
        if (method === 'recovery') notify(user,'Se utilizó un código de recuperación en el panel');
        if (claims.exp <= Date.now()/1000 || !await limit('confirmed:' + claims.jti, 1, 180000)) return expired(res);
        await resetLimit(bucket);
        return res.json({ proof:token('approval',session,claims.operation,claims.jti,30) });
    } catch (err) { next(err); }
}

module.exports = { sensitive, confirm };
