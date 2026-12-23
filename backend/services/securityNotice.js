const nodemailer = require('nodemailer');

module.exports = function notify(user, event) {
    if (process.env.NODE_ENV === 'test' || !process.env.EMAIL_USER || !process.env.EMAIL_PASS) return;
    const mail = nodemailer.createTransport({
        host: 'smtp.gmail.com', port: 587, requireTLS: true,
        auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
    });
    mail.sendMail({
        from: process.env.EMAIL_USER, to: { address:user.email },
        subject: 'Aviso de seguridad de MindFest',
        text: event + '. Si no reconoces esta acción, cambia tu contraseña y contacta con soporte.'
    }).catch(() => require('./securityMonitor').report('security_email_failed'));
};
