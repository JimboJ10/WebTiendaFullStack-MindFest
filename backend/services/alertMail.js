const nodemailer = require('nodemailer');
const { securityEmail } = require('./securityEmail');

function smtpOptions(env = process.env) {
    const port = Number(env.SMTP_PORT || 587);
    return {
        host:env.SMTP_HOST || 'smtp.gmail.com', port, secure:port === 465, requireTLS:true,
        tls:{rejectUnauthorized:true}, auth:{user:env.EMAIL_USER, pass:env.EMAIL_PASS}
    };
}

function configuration(env) {
    const required = ['EMAIL_USER', 'EMAIL_PASS', 'SECURITY_ALERT_EMAIL'];
    const invalid = required.filter(key => !env[key]?.trim());
    const {host, port} = smtpOptions(env);
    if (!/^[a-z0-9.-]+$/i.test(host)) invalid.push('SMTP_HOST');
    if (!Number.isInteger(port) || port < 1 || port > 65535) invalid.push('SMTP_PORT');
    for (const key of [env.EMAIL_FROM ? 'EMAIL_FROM' : 'EMAIL_USER','SECURITY_ALERT_EMAIL']) {
        if (!invalid.includes(key) && !/^[^@\s,;<>]+@[^@\s,;<>]+$/.test(env[key])) invalid.push(key);
    }
    if (invalid.length) return {invalid};
    return {invalid, options:{
        ...smtpOptions(env),
        connectionTimeout:5000, greetingTimeout:5000, socketTimeout:10000
    }};
}

async function checkMail(env, verify, transport = nodemailer.createTransport) {
    const {invalid, options} = configuration(env);
    if (invalid.length) return {event:'alert_config_invalid', invalid};
    if (!verify) return {event:'alert_config_ok'};
    try {
        await transport(options).verify();
        return {event:'alert_smtp_ok'};
    } catch {
        return {event:'alert_smtp_failed'};
    }
}

async function sendAlert(item, env = process.env, transport = nodemailer.createTransport) {
    if (env.NODE_ENV === 'test') return;
    const {options} = configuration(env);
    if (!options) return;
    await transport(options).sendMail({
        from:{address:env.EMAIL_FROM || env.EMAIL_USER}, to:{address:env.SECURITY_ALERT_EMAIL},
        ...securityEmail(item)
    });
}

module.exports = { smtpOptions, configuration, checkMail, sendAlert };
