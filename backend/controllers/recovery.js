const nodemailer = require('nodemailer');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt-nodejs');
const pool = require('../db/pool');
const { account, version, revokeUser, limit, digest } = require('../middlewares/session');

const mail = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 587, requireTLS: true,
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
});

module.exports = function recovery(app, transport = mail) {
    const audience = 'reset:' + app;
    const base = app === 'admin' ? process.env.ADMIN_FRONTEND_URL : process.env.FRONTEND_URL;
    const key = process.env.JWT_SECRET;
    const invalid = res => res.status(400).json({ error: 'Enlace inválido o vencido' });

    async function solicitarRestablecimiento(req, res) {
        const email = req.body?.email;
        if (req.audience !== app || typeof email !== 'string' || email.length > 100) return invalid(res);
        res.json({ success: true, message: 'Si la cuenta está habilitada, recibirás un enlace por correo.' });
        try {
            const address = email.trim().toLowerCase();
            if (!limit('reset:' + digest(address), 3, 900000)) return;
            const user = await account('email', address, app);
            if (!user) return;
            const token = jwt.sign({ id: user.usuarioid, version: version(user) }, key,
                { algorithm: 'HS256', audience, issuer: 'mindfest', expiresIn: '30m' });
            await transport.sendMail({
                from: process.env.EMAIL_USER, to: user.email, subject: 'Restablecer contraseña de MindFest',
                text: 'Este enlace caduca en 30 minutos. Si no lo solicitaste, ignora el mensaje.\n' +
                    base + '/restablecer-password?token=' + token
            });
        } catch { console.error('No se pudo entregar el correo de recuperación'); }
    }

    async function restablecerPassword(req, res, next) {
        const { token, newPassword } = req.body || {};
        if (req.audience !== app || typeof newPassword !== 'string' || newPassword.length < 8 ||
            Buffer.byteLength(newPassword) > 72) return invalid(res);
        let claims;
        try {
            claims = jwt.verify(token, key, { algorithms: ['HS256'], audience, issuer: 'mindfest' });
        } catch { return invalid(res); }
        try {
            const user = await account('id', claims.id, app);
            if (!user || claims.version !== version(user)) return invalid(res);
            const hash = await new Promise((resolve, reject) => bcrypt.hash(newPassword, bcrypt.genSaltSync(10),
                null, (err, result) => err ? reject(err) : resolve(result)));
            const result = await pool.query(
                'UPDATE usuario SET password=$1 WHERE usuarioid=$2 AND password IS NOT DISTINCT FROM $3 AND email=$4',
                [hash, user.usuarioid, user.password, user.email]);
            if (!result.rowCount) return invalid(res);
            revokeUser(user.usuarioid);
            res.json({ success: true, message: 'Contraseña restablecida. Inicia sesión nuevamente.' });
        } catch (err) { next(err); }
    }

    return { solicitarRestablecimiento, restablecerPassword };
};
