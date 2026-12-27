const test = require('node:test');
const assert = require('node:assert/strict');
const {inspect} = require('../scripts/check-production');
const api = 'https://api.mindfest.test';
const policy = 'connect-src https://api.mindfest.test wss://api.mindfest.test;';
const env = {
    NODE_ENV:'production', JWT_SECRET:'x'.repeat(40), MFA_ENCRYPTION_KEY:'a'.repeat(64),
    DB_SSL:'true', DB_HOST:'db', DB_USER:'api', DB_PASSWORD:'fixture', DB_DATABASE:'store',
    REDIS_URL:'rediss://cache.test', REDIS_NAMESPACE:'store',
    FRONTEND_URL:'https://store.mindfest.test', ADMIN_FRONTEND_URL:'https://admin.mindfest.test',
    SECURITY_LOG_FILE:__filename, SECURITY_LOG_MAX_BYTES:'10485760',
    EMAIL_USER:'test@example.org', EMAIL_PASS:'fixture', SECURITY_ALERT_EMAIL:'ops@example.org',
    PAYPAL_MODE:'live', PAYPAL_CLIENT_ID:'id', PAYPAL_CLIENT_SECRET:'fixture', PAYPAL_MERCHANT_ID:'shop', PAYPAL_WEBHOOK_ID:'hook'
};
test('Producción comprueba ambos sitios y no revela valores', () => {
    assert.deepEqual(inspect(env,api,{admin:policy,tienda:policy}),[]);
    const errors = inspect({...env,ADMIN_FRONTEND_URL:env.FRONTEND_URL,DB_SSL:'false',REDIS_URL:'redis://cache',
        PAYPAL_WEBHOOK_ID:'',MFA_ENCRYPTION_KEY:env.JWT_SECRET},api,{admin:policy,tienda:'connect-src https://api.mindfest.test;'});
    for (const key of ['orígenes distintos','DB_SSL','REDIS_URL','PAYPAL_WEBHOOK_ID','MFA_ENCRYPTION_KEY','tienda.connect-src'])
        assert.ok(errors.includes(key));
    assert.ok(!JSON.stringify(errors).includes(env.JWT_SECRET));
});
test('Se rechazan marcadores, HTTP y rutas como origen de producción', () => {
    for (const url of ['https://api.example.com','http://api.test','https://localhost','https://api.test/path'])
        assert.ok(inspect(env,url,{admin:policy}).includes('api-origin.production.ts'));
});
