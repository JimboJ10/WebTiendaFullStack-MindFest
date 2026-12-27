const { generateTwoFactorSecret, generateQRCode, verifyTwoFactorCode } = require('../utils/twoFactorUtils');
const { account, version, revokeUser, save, limit, throttled } = require('../middlewares/session');
const factor = require('../services/factor');
const passwords = require('../services/passwords');
const notify = require('../services/securityNotice');
const pool = require('../db/pool');

const invalid = res => res.status(400).json({ error: 'Revisa tu contraseña y el código o vuelve a iniciar el proceso' });

async function configurar2FA(req, res, next) {
    try {
        if (!await limit('setup:' + req.user.id, 5, 600000)) return throttled(res);
        const user = await account('id', req.user.id, req.audience);
        if (!user || !await passwords.verify(req.body.password,user.password)) return invalid(res);
        // Sustituir un autenticador exige demostrar posesión del anterior o usar un código de respaldo.
        if (user.two_factor_enabled && !await factor.consume(user,req.body.code)) return invalid(res);
        const secret = generateTwoFactorSecret(user);
        const qrCode = await generateQRCode(secret);
        req.sessionState.setup = { secret: secret.base32, version:version(user), expires: Date.now() + 300000 };
        await save(req.sessionState);
        res.json({ secret: secret.base32, qrCode });
    } catch (err) { next(err); }
}

async function verificar2FA(req, res, next) {
    try {
        const pending = req.sessionState.setup;
        if (!await limit('verify:' + req.user.id, 5, 300000)) return throttled(res);
        if (!pending || pending.expires <= Date.now() || !/^\d{6}$/.test(req.body.token) ||
            !verifyTwoFactorCode({ base32:pending.secret }, req.body.token)) return invalid(res);
        pending.verified = true;
        await save(req.sessionState);
        res.json({ success: true });
    } catch (err) { next(err); }
}

async function cambiarEstado2FA(req, res, next) {
    try {
        const { enabled, code, password } = req.body;
        const pending = req.sessionState.setup;
        const user = await account('id', req.user.id, req.audience);
        if (!user || typeof enabled !== 'boolean') return invalid(res);
        if (!await limit('mfa:' + req.user.id, 5, 300000)) return throttled(res);
        if (enabled) {
            if (!pending?.verified || pending.expires <= Date.now() || pending.version !== version(user)) return invalid(res);
        } else {
            if (factor.mandatory(user)) return res.status(403).json({ error:'El panel requiere 2FA' });
            if (!await passwords.verify(password,user.password) || !await factor.consume(user,code)) return invalid(res);
        }
        delete req.sessionState.setup;
        const secret = enabled ? factor.encrypt(user.usuarioid,pending.secret) : null;
        const backup = enabled ? factor.issue(user.usuarioid) : { hashes:[], codes:[] };
        const updated = await pool.query(`WITH changed AS (
            UPDATE usuario SET two_factor_enabled=$1, two_factor_secret=$2
            WHERE usuarioid=$3 AND two_factor_enabled IS NOT DISTINCT FROM $4
              AND two_factor_secret IS NOT DISTINCT FROM $5 AND password=$6 RETURNING usuarioid
        )
        INSERT INTO seguridad.factor(usuarioid,codigos) SELECT usuarioid,$7::text[] FROM changed
        ON CONFLICT(usuarioid) DO UPDATE SET codigos=EXCLUDED.codigos, ultimo_paso=-1`,
        [enabled,secret,user.usuarioid,user.two_factor_enabled,user.two_factor_secret,user.password,backup.hashes]);
        if (!updated.rowCount) return invalid(res);
        await revokeUser(user.usuarioid, req.sessionState);
        req.sessionState.version = version({ ...user, two_factor_enabled: enabled, two_factor_secret: secret });
        await save(req.sessionState);
        notify(user, enabled ? 'Se configuró la autenticación en dos pasos' : 'Se desactivó la autenticación en dos pasos',
            enabled ? 'mfa_enabled' : 'mfa_disabled');
        res.json({ success:true, recoveryCodes:backup.codes, message:enabled ? '2FA activado' : '2FA desactivado' });
    } catch (err) { next(err); }
}

async function obtenerEstado2FA(req, res, next) {
    try {
        const user = await account('id', req.user.id, req.audience);
        res.json({ enabled:Boolean(user?.two_factor_enabled), mandatory:factor.mandatory(user) });
    } catch (err) { next(err); }
}

module.exports = { configurar2FA, verificar2FA, cambiarEstado2FA, obtenerEstado2FA };
