const nodemailer = require('nodemailer');
const { smtpOptions } = require('./alertMail');
const { securityEmail } = require('./securityEmail');

module.exports = function notify(user, event, auditEvent) {
    if (auditEvent) require('./securityMonitor').info(auditEvent);
    if (process.env.NODE_ENV === 'test' || !process.env.EMAIL_USER || !process.env.EMAIL_PASS) return;
    const mail = nodemailer.createTransport(smtpOptions());
    mail.sendMail({
        from: process.env.EMAIL_FROM || process.env.EMAIL_USER, to: { address:user.email },
        ...securityEmail({event}, {account:true})
    }).catch(() => require('./securityMonitor').report('security_email_failed'));
};
