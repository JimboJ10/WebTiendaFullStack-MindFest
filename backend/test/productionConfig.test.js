const test = require('node:test');
const assert = require('node:assert/strict');
const {inspect} = require('../scripts/check-production');
const {render,sources} = require('../../deploy/render');
const {behindProxy,clientAddress,requireProxy} = require('../middlewares/https');
const api = 'https://api.mindfest.test';
const policy = `add_header Strict-Transport-Security "max-age=31536000" always;
script-src 'self'; frame-ancestors 'none'; upgrade-insecure-requests; connect-src https://api.mindfest.test wss://api.mindfest.test;`;
const env = {
    API_HOST:'127.0.0.1', TRUST_LOCAL_PROXY:'true',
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

test('El despliegue exige un proxy local y políticas HTTPS completas', () => {
    const errors = inspect({...env,TRUST_LOCAL_PROXY:'false',API_HOST:'0.0.0.0',PORT:'80'},api,
        {admin:policy.replace('31536000','0'),tienda:policy.replace("script-src", "script-src 'unsafe-inline'")});
    for (const item of ['TRUST_LOCAL_PROXY','API_HOST','PORT','admin.HSTS','tienda.CSP']) assert.ok(errors.includes(item));
    const {api:origin,policies} = sources();
    assert.deepEqual(inspect(env,api,Object.fromEntries(Object.entries(policies).map(([name,html])=>
        [name,html.replaceAll(new URL(origin).hostname,new URL(api).hostname)]))),[]);
});

test('Las plantillas de Nginx no incluyen credenciales ni orígenes ambiguos',()=>{
    const {policies} = sources();
    const config = render(env,api,policies);
    assert.doesNotMatch(config,/@@|fixture|\$http_host/);
    assert.equal(config.match(/return 308/g).length,3);
    assert.match(config,/proxy_pass http:\/\/127\.0\.0\.1:3000;/);
    assert.throws(()=>render({...env,PORT:'443'},api,policies));
    assert.throws(()=>render({...env,FRONTEND_URL:api},api,policies));
    assert.throws(()=>render(env,api+'/ruta',policies));
});

test('Solo el proxy local en producción identifica la IP para HTTP y Socket.IO',()=>{
    const req = {socket:{remoteAddress:'127.0.0.1'},headers:{'x-forwarded-for':'192.0.2.1','x-forwarded-proto':'https'}};
    assert.equal(behindProxy(env),true);
    assert.equal(behindProxy({...env,NODE_ENV:'development'}),false);
    assert.equal(clientAddress(req,false),'127.0.0.1');
    assert.equal(clientAddress(req,true),'192.0.2.1');
    assert.equal(clientAddress({...req,socket:{remoteAddress:'192.0.2.2'}},true),null);
    req.headers['x-forwarded-for']='2001:db8::1';
    assert.equal(clientAddress(req,true),'2001:db8::1');
    req.headers['x-forwarded-for']='192.0.2.2, 192.0.2.3';
    assert.equal(clientAddress(req,true),null);
    req.headers['x-forwarded-for']='192.0.2.1';
    req.headers['x-forwarded-proto']='http';
    const res={end(){}};
    requireProxy(req,res,()=>assert.fail('No se esperaba continuar'));
    assert.equal(res.statusCode,403);
});
