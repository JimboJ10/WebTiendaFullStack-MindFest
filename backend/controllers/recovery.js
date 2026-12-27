const nodemailer = require('nodemailer');
const jwt = require('jsonwebtoken');
const passwords = require('../services/passwords');
const pool = require('../db/pool');
const monitor = require('../services/securityMonitor');
const { account, version, revokeUser, limit, digest } = require('../middlewares/session');
const windowMs = 15 * 60000;

const mail = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 587, requireTLS: true,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000,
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
            // Aplicar la cuota de origen antes de reservar contadores por dirección.
            if (!await limit('reset-ip:' + app + ':' + digest(req.ip), 20, windowMs)) {
                monitor.report('recovery_ip_limited', 5);
                return;
            }
            const address = email.trim().toLowerCase();
            if (!address) return;
            if (!await limit('reset:' + digest(address), 3, windowMs)) {
                monitor.report('recovery_address_limited', 5);
                return;
            }
            const user = await account('email', address, app);
            if (!user) return;
            // El destinatario procede de la cuenta y debe ser un único buzón.
            if (typeof user.email !== 'string' || !/^[^@\s,;<>]+@[^@\s,;<>]+$/.test(user.email)) {
                monitor.report('recovery_recipient_invalid');
                return;
            }
            const token = jwt.sign({ id: user.usuarioid, version: version(user) }, key,
                { algorithm: 'HS256', audience, issuer: 'mindfest', expiresIn: '30m' });
            const message = {
                from: process.env.EMAIL_USER, to: { address: user.email }, subject: 'Restablecer contraseña de MindFest',
                text: 'Este enlace caduca en 30 minutos. Si no lo solicitaste, ignora el mensaje.\n' +
                    base + '/restablecer-password#token=' + encodeURIComponent(token)
            };
            try {
                await transport.sendMail(message);
            } catch {
                monitor.report('recovery_email_failed');
            }
        } catch {
            monitor.report('recovery_request_failed');
        }
    }

    async function restablecerPassword(req, res, next) {
        const { token, newPassword } = req.body || {};
        if (req.audience !== app) return invalid(res);
        if (!passwords.valid(newPassword)) return res.status(400).json({ error: passwords.message });
        let claims;
        try {
            claims = jwt.verify(token, key, { algorithms: ['HS256'], audience, issuer: 'mindfest' });
        } catch { return invalid(res); }
        try {
            const user = await account('id', claims.id, app);
            if (!user || claims.version !== version(user)) return invalid(res);
            const hash = await passwords.hash(newPassword);
            const result = await pool.query(
                'UPDATE usuario SET password=$1 WHERE usuarioid=$2 AND password IS NOT DISTINCT FROM $3 AND email=$4',
                [hash, user.usuarioid, user.password, user.email]);
            if (!result.rowCount) return invalid(res);
            await revokeUser(user.usuarioid);
            require('../services/securityNotice')(user,'Se restableció tu contraseña');
            res.json({ success: true, message: 'Contraseña restablecida. Inicia sesión nuevamente.' });
        } catch (err) { next(err); }
    }

    return { solicitarRestablecimiento, restablecerPassword };
};
