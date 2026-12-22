const { generateTwoFactorSecret, generateQRCode, verifyTwoFactorCode } = require('../utils/twoFactorUtils');
const { account, version, revokeUser, limit, throttled } = require('../middlewares/session');
const pool = require('../db/pool');

const invalid = res => res.status(400).json({ error: 'Código incorrecto o solicitud vencida' });
const valid = (secret, code) => typeof code === 'string' && /^\d{6}$/.test(code) &&
    Boolean(secret) && verifyTwoFactorCode({ base32: secret }, code);

async function configurar2FA(req, res, next) {
    try {
        const user = await account('id', req.user.id, req.audience);
        if (!user || user.two_factor_enabled) return invalid(res);
        if (!limit('setup:' + req.user.id, 10, 600000)) return throttled(res);
        const secret = generateTwoFactorSecret(user);
        const qrCode = await generateQRCode(secret);
        req.sessionState.setup = { secret: secret.base32, expires: Date.now() + 300000 };
        res.json({ secret: secret.base32, qrCode });
    } catch (err) { next(err); }
}

function verificar2FA(req, res) {
    const pending = req.sessionState.setup;
    if (!limit('verify:' + req.user.id, 5, 300000)) return throttled(res);
    if (!pending || pending.expires <= Date.now() || !valid(pending.secret, req.body.token)) return invalid(res);
    pending.verified = true;
    res.json({ success: true });
}

async function cambiarEstado2FA(req, res, next) {
    try {
        const { enabled, code } = req.body;
        const pending = req.sessionState.setup;
        const user = await account('id', req.user.id, req.audience);
        if (!user || typeof enabled !== 'boolean' || enabled === user.two_factor_enabled) return invalid(res);
        if (!limit('mfa:' + req.user.id, 5, 300000)) return throttled(res);
        if (enabled && (!pending?.verified || pending.expires <= Date.now())) return invalid(res);
        if (!enabled && !valid(user.two_factor_secret, code)) return invalid(res);
        delete req.sessionState.setup;
        const secret = enabled ? pending.secret : null;
        const updated = await pool.query(
            'UPDATE usuario SET two_factor_enabled=$1, two_factor_secret=$2 WHERE usuarioid=$3 AND two_factor_enabled=$4',
            [enabled, secret, user.usuarioid, user.two_factor_enabled]);
        if (!updated.rowCount) return invalid(res);
        revokeUser(user.usuarioid, req.sessionState);
        req.sessionState.version = version({ ...user, two_factor_enabled: enabled, two_factor_secret: secret });
        res.json({ success: true, message: enabled ? '2FA activado' : '2FA desactivado' });
    } catch (err) { next(err); }
}

async function obtenerEstado2FA(req, res, next) {
    try {
        const user = await account('id', req.user.id, req.audience);
        res.json({ enabled: Boolean(user?.two_factor_enabled) });
    } catch (err) { next(err); }
}

module.exports = { configurar2FA, verificar2FA, cambiarEstado2FA, obtenerEstado2FA };
