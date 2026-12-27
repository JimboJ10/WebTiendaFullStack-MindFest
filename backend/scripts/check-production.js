const fs = require('node:fs');
const path = require('node:path');
const {configuration} = require('../services/alertMail');

function publicOrigin(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && url.origin === value &&
            !/(^|\.)(localhost|example\.(com|net|org))$|^127\.|^\[::1\]$|^0\.0\.0\.0$/i.test(url.hostname);
    } catch { return false; }
}

function inspect(env, api, policies) {
    const issues = new Set();
    const requireField = key => {
        if (!env[key]?.trim() || /^your_|^changeme$/i.test(env[key])) issues.add(key);
    };
    if (env.NODE_ENV !== 'production') issues.add('NODE_ENV');
    if (env.TRUST_LOCAL_PROXY !== 'true') issues.add('TRUST_LOCAL_PROXY');
    if (env.API_HOST !== '127.0.0.1') issues.add('API_HOST');
    if (!/^\d{1,5}$/.test(env.PORT || '3000') || +env.PORT > 65535 || +(env.PORT || 3000) < 1024) issues.add('PORT');
    for (const key of ['JWT_SECRET','DB_HOST','DB_DATABASE','DB_USER','DB_PASSWORD','REDIS_NAMESPACE',
        'SECURITY_LOG_FILE','EMAIL_PASS','EMAIL_USER','SECURITY_ALERT_EMAIL']) requireField(key);
    if (!(env.JWT_SECRET?.length >= 32)) issues.add('JWT_SECRET');
    if (!/^[a-f0-9]{64}$/i.test(env.MFA_ENCRYPTION_KEY || '') || env.JWT_SECRET === env.MFA_ENCRYPTION_KEY)
        issues.add('MFA_ENCRYPTION_KEY');
    if (env.DB_SSL !== 'true') issues.add('DB_SSL');
    if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') issues.add('NODE_TLS_REJECT_UNAUTHORIZED');
    if (env.DB_PORT && (!/^\d+$/.test(env.DB_PORT) || +env.DB_PORT < 1 || +env.DB_PORT > 65535)) issues.add('DB_PORT');
    if (!URL.canParse(env.REDIS_URL) || new URL(env.REDIS_URL).protocol !== 'rediss:' ||
        !new URL(env.REDIS_URL).hostname) issues.add('REDIS_URL');
    for (const key of ['FRONTEND_URL','ADMIN_FRONTEND_URL']) if (!publicOrigin(env[key])) issues.add(key);
    if (!publicOrigin(api)) issues.add('api-origin.production.ts');
    if (new Set([api,env.FRONTEND_URL,env.ADMIN_FRONTEND_URL]).size !== 3) issues.add('orígenes distintos');
    for (const [name,policy] of Object.entries(policies)) {
        if (!/add_header Strict-Transport-Security "max-age=31536000" always;/.test(policy)) issues.add(name+'.HSTS');
        const scripts = policy.match(/script-src ([^;]+)/)?.[1] || '';
        if (!scripts.includes("'self'") || /unsafe-|\s\*|http:/.test(scripts) ||
            !policy.includes("frame-ancestors 'none'") || !policy.includes('upgrade-insecure-requests'))
            issues.add(name+'.CSP');
        const sources = policy.match(/connect-src ([^;]+)/)?.[1].split(/\s+/) || [];
        if (!sources.includes(api) || !sources.includes(api.replace(/^https:/,'wss:'))) issues.add(name+'.connect-src');
    }
    for (const key of configuration(env).invalid) issues.add(key);
    if (env.SECURITY_LOG_FILE && !path.isAbsolute(env.SECURITY_LOG_FILE)) issues.add('SECURITY_LOG_FILE');
    const bytes = Number(env.SECURITY_LOG_MAX_BYTES), keep = Number(env.SECURITY_LOG_KEEP || 5);
    if (!Number.isSafeInteger(bytes) || bytes < 1) issues.add('SECURITY_LOG_MAX_BYTES');
    if (!Number.isInteger(keep) || keep < 1 || keep > 30) issues.add('SECURITY_LOG_KEEP');
    if (env.PAYPAL_MODE !== 'live') issues.add('PAYPAL_MODE');
    for (const key of ['PAYPAL_CLIENT_ID','PAYPAL_CLIENT_SECRET','PAYPAL_MERCHANT_ID','PAYPAL_WEBHOOK_ID']) requireField(key);
    return [...issues];
}

if (require.main === module) {
    require('dotenv').config({quiet:true, path:path.resolve(__dirname,'../.env')});
    const {render,sources} = require('../../deploy/render');
    const {api,policies} = sources();
    const issues = inspect(process.env,api,policies);
    let config;
    try { config = render(process.env,api,policies); }
    catch { issues.push('nginx.hosts'); }
    if (!issues.length && process.argv.includes('--nginx')) {
        const dir = path.resolve(__dirname,'../../deploy/generated');
        fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(path.join(dir,'mindfest.conf'),config);
    }
    console.log(JSON.stringify({ready:!issues.length, issues}));
    if (issues.length) process.exitCode = 1;
}
module.exports = {inspect};
