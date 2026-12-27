const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const speakeasy = require('speakeasy');

process.env.NODE_ENV = 'test';
process.env.MFA_ENCRYPTION_KEY = randomBytes(32).toString('hex');
process.env.ADMIN_REQUIRE_2FA = 'false';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.FRONTEND_URL = 'http://localhost:4400';
process.env.ADMIN_FRONTEND_URL = 'http://localhost:4300';
const pool = require('../db/pool');
const auth = require('../middlewares/session');
const gates = require('../middlewares/authMiddleware');
const mfa = require('../controllers/2faController');
const password = randomBytes(15).toString('hex');
const hash = bcrypt.hashSync(password, bcrypt.genSaltSync(4));

function fixture(t, app = 'tienda', role = 'Cliente') {
    const user = { usuarioid: 101, email: 'test@example.test', password: hash, rol: role, two_factor_enabled: false };
    let recovery = [];
    let last = -1;
    t.mock.method(pool, 'query', async (query, args) => {
        if (query.includes('FROM usuario u')) return { rows: [{ ...user }] };
        if (query.includes('SET password=$1')) {
            if (args[2] !== user.password) return { rowCount: 0 };
            user.password = args[0];
            return { rowCount: 1 };
        }
        if (query.startsWith('INSERT INTO seguridad.factor')) {
            if (args[1] <= last) return { rowCount:0 };
            last = args[1];
            return { rowCount:1 };
        }
        if (query.startsWith('UPDATE seguridad.factor')) {
            if (!recovery.includes(args[1])) return { rowCount:0 };
            recovery = recovery.filter(x=>x!==args[1]);
            return { rowCount:1 };
        }
        if (query.includes('SET two_factor_enabled')) {
            recovery = args[6];
            user.two_factor_enabled = args[0];
            user.two_factor_secret = args[1];
            return { rowCount: 1 };
        }
        if (query.startsWith('SELECT 1 FROM')) return { rowCount: args[0] === '42' ? 1 : 0 };
        throw Error('Consulta no prevista');
    });
    const cookies = {};
    const req = {
        audience: app, ip: '127.0.0.1', params: {}, body: { email: user.email, password },
        headers: { origin: app === 'admin' ? process.env.ADMIN_FRONTEND_URL : process.env.FRONTEND_URL }
    };
    const res = {
        code: 200,
        cookie(name, value, opts) {
            assert.equal(opts.httpOnly, true);
            assert.equal(opts.sameSite, 'strict');
            cookies[name] = value;
            req.headers.cookie = Object.entries(cookies).map(([k,v]) => k + '=' + v).join('; ');
        },
        clearCookie(name) { delete cookies[name]; },
        status(n) { this.code = n; return this; },
        sendStatus(n) { this.code = n; },
        json(value) { this.data = value; }
    };
    const call = async fn => {
        res.code = 200;
        res.data = undefined;
        await fn(req, res, err => { if (err) throw err; res.code = 204; });
        return res.code;
    };
    return { req, res, call, user, login: () => call(auth.login(app)) };
}

test('Solo Admin puede consultar el panel de seguridad', async t => {
    const route = require('../routes/admin').stack.find(layer=>layer.route?.path==='/admin/seguridad/estado').route;
    const gate = route.stack[0].handle;
    assert.equal(gate,gates.authMiddleware);
    for (const role of ['Cliente','Encargado de Compras','Admin']) {
        await t.test(role,async sub=>{
            const {call,login} = fixture(sub,role==='Cliente'?'tienda':'admin',role);
            assert.equal(await call(gate),401);
            assert.equal(await login(),200);
            assert.equal(await call(gate),role==='Admin'?204:403);
        });
    }
});

test('El navegador recibe una cookie HttpOnly y un perfil sin credenciales', async t => {
    const { req, res, login, call } = fixture(t);
    assert.equal(await login(), 200);
    assert.ok(res.data.success);
    assert.match((await auth.account('id',101,'tienda')).password,/^\$argon2id\$/);
    assert.ok(!res.data.token && !res.data.usuario.password);
    assert.equal(await call(gates.customer), 204);
    assert.equal(await call(gates.authMiddleware), 403);
    assert.equal(await call(gates.purchasing), 403);
    req.headers.origin = process.env.ADMIN_FRONTEND_URL;
    assert.equal(await call(gates.signedIn), 401);
    req.headers.origin = process.env.FRONTEND_URL;
    await call(auth.logout);
    assert.equal(await call(gates.signedIn), 401);
});

test('Compras tiene su propio alcance y un cambio de rol invalida la sesión', async t => {
    const { login, user, call } = fixture(t, 'admin', 'Encargado de Compras');
    assert.equal(await login(), 200);
    assert.equal(await call(gates.purchasing), 204);
    assert.equal(await call(gates.authMiddleware), 403);
    user.rol = 'Admin';
    assert.equal(await call(gates.authMiddleware), 401);
});

test('El administrador accede al panel pero no opera el carrito del cliente', async t => {
    const { login, user, call } = fixture(t, 'admin', 'Admin');
    await login();
    assert.equal(await call(gates.authMiddleware), 204);
    assert.equal(await call(gates.customer), 403);
    user.password = 'changed';
    assert.equal(await call(gates.authMiddleware), 401);
});

test('Los recursos y las escrituras se vinculan a la identidad autenticada', async t => {
    const { login, req, call } = fixture(t);
    await login();
    await call(gates.customer);
    req.params.id = '102';
    assert.equal(await call(gates.ownId), 403);
    req.params.id = '101';
    assert.equal(await call(gates.ownId), 204);
    req.body = { usuarioid: 102 };
    assert.equal(await call(gates.ownerBody), 403);
    req.body = {};
    assert.equal(await call(gates.ownerBody), 204);
    assert.equal(req.body.usuarioid, 101);
    for (const type of ['sale', 'cart', 'address']) {
        for (const id of ['42', '43']) {
            req.params = { id, ventaid: id };
            req.body.direccionid = id;
            assert.equal(await call(gates.owns(type)), id === '42' ? 204 : 403);
        }
    }
});

test('2FA exige confirmación, emite un desafío de un solo uso y comprueba la desactivación', async t => {
    const { user, req, res, login, call } = fixture(t);
    await login();
    await call(gates.signedIn);
    req.body = { password:'incorrecta' };
    assert.equal(await call(mfa.configurar2FA),400);
    req.body = { password };
    await call(mfa.configurar2FA);
    const secret = res.data.secret;
    req.body = { enabled: true };
    assert.equal(await call(mfa.cambiarEstado2FA), 400);
    const code = speakeasy.totp({ secret, encoding: 'base32' });
    req.body = { token: code };
    assert.equal(await call(mfa.verificar2FA), 200);
    req.body = { enabled: true };
    assert.equal(await call(mfa.cambiarEstado2FA), 200);
    const backup = res.data.recoveryCodes;
    assert.equal(backup.length,8);
    assert.match(user.two_factor_secret,/^v1:/);
    assert.ok(!user.two_factor_secret.includes(secret));
    await call(auth.logout);
    req.body = { email: user.email, password };
    await login();
    assert.deepEqual(res.data, { requiresTwoFactor: true });
    assert.equal(await call(gates.signedIn), 401);
    req.body = { twoFactorCode: code };
    assert.equal(await login(), 200);
    assert.equal(await login(), 401);
    assert.equal(await call(gates.customer), 204);
    req.body = { enabled: false };
    assert.equal(await call(mfa.cambiarEstado2FA), 400);
    req.body = { enabled:false, code, password };
    assert.equal(await call(mfa.cambiarEstado2FA),400);
    await call(auth.logout);
    req.body = { email:user.email, password };
    await login();
    req.body = { twoFactorCode:backup[0] };
    assert.equal(await login(),200);
    await call(auth.logout);
    req.body = { email:user.email, password };
    await login();
    req.body = { twoFactorCode:backup[0] };
    assert.equal(await login(),401);
    req.body = { twoFactorCode:backup[1] };
    assert.equal(await login(),200);
    await call(gates.customer);
    req.body = { enabled:false, code:backup[2], password };
    assert.equal(await call(mfa.cambiarEstado2FA),200);
});

test('2FA conserva la verificación mientras haya intentos y la cierra al quinto rechazo', async t => {
    const { req, res, user, login } = fixture(t);
    user.usuarioid = 3001;
    user.two_factor_enabled = true;
    t.mock.method(require('../services/factor'), 'consume', async () => false);
    const clear = t.mock.method(res,'clearCookie');
    assert.equal(await login(),200);
    req.body = { twoFactorCode:'prueba' };
    for (let i=1;i<5;i++) {
        assert.equal(await login(),401);
        assert.equal(res.data.restartLogin,undefined);
        assert.equal(clear.mock.callCount(),0);
    }
    assert.equal(await login(),401);
    assert.deepEqual(res.data,{error:'Credenciales inválidas',restartLogin:true});
    assert.deepEqual(clear.mock.calls.map(c => c.arguments[0]),['mf_tienda_challenge']);
});

test('2FA descarta un desafío vencido sin consultar el segundo factor', async t => {
    const { req, res, user, login } = fixture(t,'admin','Admin');
    user.usuarioid = 3002;
    user.two_factor_enabled = true;
    const consume = t.mock.method(require('../services/factor'),'consume',async () => false);
    const clear = t.mock.method(res,'clearCookie');
    assert.equal(await login(),200);
    const later = Date.now() + 301000;
    t.mock.method(Date,'now',() => later);
    req.body = { twoFactorCode:'prueba' };
    assert.equal(await login(),401);
    assert.equal(res.data.restartLogin,true);
    assert.equal(consume.mock.callCount(),0);
    assert.deepEqual(clear.mock.calls.map(c => c.arguments[0]),['mf_admin_challenge']);
});

test('2FA indica que debe reiniciarse el acceso cuando se alcanza el límite de la cuenta', async t => {
    const { req, res, user, login } = fixture(t);
    user.usuarioid = 3003;
    user.two_factor_enabled = true;
    assert.equal(await login(),200);
    for (let i=0;i<10;i++) await auth.limit('login-factor:3003',10,300000);
    req.body = { twoFactorCode:'prueba' };
    assert.equal(await login(),429);
    assert.equal(res.data.restartLogin,true);
});

test('Las escrituras necesitan origen conocido y cabecera de la aplicación', t => {
    const { req, res } = fixture(t);
    req.method = 'POST';
    req.get = name => req.headers[name];
    res.set = () => {};
    const check = () => auth.browserSession(req, res, () => { res.code = 204; });
    check();
    assert.equal(res.code, 403);
    req.headers['X-MindFest'] = 'tienda';
    check();
    assert.equal(res.code, 204);
    req.headers.origin = 'https://other.example';
    check();
    assert.equal(res.code, 403);
});

test('Una sesión inactiva caduca y el contador de acceso tiene límite', async t => {
    const { login, call } = fixture(t, 'admin', 'Admin');
    const now = Date.now();
    await login();
    t.mock.method(Date, 'now', () => now + 31 * 60000);
    assert.equal(await call(gates.signedIn), 401);
    for (let i = 0; i < 5; i++) assert.ok(auth.limit('test', 5, 10000));
    assert.equal(auth.limit('test', 5, 10000), false);
});

test('Toda ruta nueva exige una política o una declaración pública explícita', () => {
    const fs = require('node:fs');
    const allowed = new Set([
        'post /login', 'post /login-cliente', 'post /register', 'post /forgot-password',
        'post /reset-password', 'post /solicitar-restablecimiento-1', 'post /restablecer-password-1',
        'get /categorias', 'get /listar_productos_clientes', 'get /obtener_portada/:portada',
        'get /obtener_producto/:id', 'get /obtener_producto_por_titulo/:titulo',
        'get /obtener_review_producto_publico/:productoid', 'get /buscar_productos',
        'get /promociones_publicas', 'post /validar_codigo/:codigo', 'post /aplicar_automatica'
    ]);
    const roles = [gates.authMiddleware, gates.customer, gates.purchasing, gates.signedIn, gates.adminOrCustomer];
    for (const f of fs.readdirSync(require('node:path').join(__dirname, '../routes'))) {
        for (const { route } of require('../routes/' + f).stack) {
            if (!route) continue;
            for (const method of Object.keys(route.methods)) {
                const id = method + ' ' + route.path;
                assert.ok(allowed.has(id) || roles.includes(route.stack[0].handle), id);
            }
        }
    }
});

test('La recuperación usa un enlace de un solo uso limitado a su aplicación, sin enviar correo real', async t => {
    const { req, user, call, res, login } = fixture(t);
    await login();
    let link;
    const recovery = require('../controllers/recovery')('tienda', {
        sendMail: async ({ text }) => { link = new URL(text.split('\n')[1]); }
    });
    await call(recovery.solicitarRestablecimiento);
    assert.equal(link.origin,process.env.FRONTEND_URL);
    assert.equal(link.pathname,'/restablecer-password');
    assert.equal(link.search,'');
    const token = new URLSearchParams(link.hash.slice(1)).get('token');
    assert.ok(token);
    const query = pool.query;
    pool.query = async (sql, args) => {
        if (!sql.startsWith('UPDATE usuario SET password')) return query(sql, args);
        user.password = args[0];
        return { rowCount: 1 };
    };
    try {
        req.body = { token, newPassword: 'Az9!' + randomBytes(18).toString('hex') };
        req.audience = 'admin';
        assert.equal(await call(require('../controllers/recovery')('admin').restablecerPassword), 400);
        req.audience = 'tienda';
        assert.equal(await call(recovery.restablecerPassword), 200);
        assert.equal(res.data.success, true);
        assert.equal(await call(recovery.restablecerPassword), 400);
        assert.equal(await call(gates.signedIn), 401);
    } finally { pool.query = query; }
});

test('El correo del panel dirige al formulario con el código en el fragmento', async t => {
    const { req, call } = fixture(t,'admin','Admin');
    req.body.email = 'panel@example.test';
    let link;
    const recovery = require('../controllers/recovery')('admin', {
        sendMail: async ({text}) => { link = new URL(text.split('\n')[1]); }
    });
    await call(recovery.solicitarRestablecimiento);
    assert.equal(link.origin,process.env.ADMIN_FRONTEND_URL);
    assert.equal(link.pathname,'/restablecer-password');
    assert.equal(link.search,'');
    assert.ok(new URLSearchParams(link.hash.slice(1)).get('token'));
});

test('La recuperación aplica las cuotas de origen y correo antes de consultar la cuenta', async t => {
    const { req, res, call, user } = fixture(t);
    req.ip = '192.0.2.32';
    user.email = 'cuota+prueba@example.test';
    req.body = {email:'  CUOTA+prueba@example.test  '};
    const report = t.mock.method(require('../services/securityMonitor'),'report',() => {});
    const sent = [];
    const recovery = require('../controllers/recovery')('tienda',{
        sendMail: async message => sent.push(message.to)
    });
    const request = () => call(recovery.solicitarRestablecimiento);
    assert.equal(await request(),200);
    const expected = res.data;
    req.body.email = user.email;
    for (let i=0;i<3;i++) {
        assert.equal(await request(),200);
        assert.deepEqual(res.data,expected);
    }
    assert.deepEqual(sent,Array(3).fill({address:user.email}));
    assert.equal(pool.query.mock.callCount(),3);
    const bucket = 'reset-ip:tienda:' + auth.digest(req.ip);
    for (let i=4;i<20;i++) assert.equal(await auth.limit(bucket,20,900000),true);
    req.body.email = 'segunda@example.test';
    assert.equal(await request(),200);
    assert.deepEqual(res.data,expected);
    assert.equal(pool.query.mock.callCount(),3);
    assert.equal(sent.length,3);
    assert.deepEqual(report.mock.calls.map(c => c.arguments),[
        ['recovery_address_limited',5], ['recovery_ip_limited',5]
    ]);
});

test('La recuperación mantiene la respuesta y evita datos privados en alertas de entrega', async t => {
    const { req, res, call, user } = fixture(t,'admin','Admin');
    req.ip = '192.0.2.33';
    req.body = {email:'aviso@example.test'};
    user.email = req.body.email;
    const report = t.mock.method(require('../services/securityMonitor'),'report',() => {});
    let deliveries = 0;
    const recovery = require('../controllers/recovery')('admin',{
        async sendMail(message) {
            deliveries++;
            throw Error(message.text + user.email);
        }
    });
    const request = () => call(recovery.solicitarRestablecimiento);
    assert.equal(await request(),200);
    const expected = res.data;
    user.email = 'uno@example.test,otro@example.test';
    assert.equal(await request(),200);
    assert.deepEqual(res.data,expected);
    pool.query.mock.mockImplementation(async () => ({rows:[]}));
    assert.equal(await request(),200);
    assert.deepEqual(res.data,expected);
    assert.equal(deliveries,1);
    assert.deepEqual(report.mock.calls.map(c => c.arguments),[
        ['recovery_email_failed'], ['recovery_recipient_invalid']
    ]);
});

test('Argon2id conserva contraseñas largas sin truncarlas y exige la política al crear', async () => {
    const passwords = require('../services/passwords');
    const value = 'Árbol9!' + 'a'.repeat(85);
    assert.ok(passwords.valid(value));
    assert.ok(!passwords.valid('Ab1!'));
    for (const invalid of ['SinSimbolo1','solo-minúsculas-1','SinNumeros!','MAYUSCULA1!','A1!'+'a'.repeat(126)]) {
        assert.equal(passwords.valid(invalid),false);
    }
    const hash = await passwords.hash(value);
    assert.ok(await passwords.verify(value,hash));
    assert.equal(await passwords.verify(value + 'x',hash),false);
});

test('El cifrado del segundo factor queda ligado a la cuenta y detecta modificaciones', () => {
    const factor = require('../services/factor');
    const value = randomBytes(20).toString('hex');
    const sealed = factor.encrypt(12,value);
    assert.equal(factor.decrypt(12,sealed),value);
    assert.throws(()=>factor.decrypt(13,sealed));
    assert.throws(()=>factor.decrypt(12,sealed.slice(0,-5)+'AAAAA'));
});

test('Un administrador con inscripción obligatoria solo accede a configuración hasta activar 2FA', async t => {
    process.env.ADMIN_REQUIRE_2FA = 'true';
    t.after(()=>{process.env.ADMIN_REQUIRE_2FA='false';});
    const { login,req,res,call,user } = fixture(t,'admin','Admin');
    user.usuarioid=234;
    await login();
    assert.equal(res.data.usuario.requiresEnrollment,true);
    req.path='/listar_productos';
    assert.equal(await call(gates.authMiddleware),403);
    req.path='/2fa/configurar';
    assert.equal(await call(gates.signedIn),204);
    req.body={enabled:false};
    assert.equal(await call(mfa.cambiarEstado2FA),403);
    await call(auth.logout);
});

test('Revocar una sesión individual no cierra la actual ni expone su cookie', async t => {
    const { login,req,res,call } = fixture(t);
    await login();
    const first = req.headers.cookie;
    req.headers.cookie='';
    await login();
    const second = req.headers.cookie;
    await call(gates.signedIn);
    await call(auth.devices);
    const other=res.data.find(item=>!item.current);
    assert.ok(other);
    assert.ok(!JSON.stringify(res.data).includes(first));
    req.params.device=other.id;
    assert.equal(await call(auth.removeDevice),204);
    req.headers.cookie=first;
    assert.equal(await call(gates.signedIn),401);
    req.headers.cookie=second;
    assert.equal(await call(gates.signedIn),204);
});

const { sensitive, confirm } = require('../middlewares/confirmation');

test('La traza vincula la confirmación al resultado HTTP sin guardar credenciales', async t => {
    const express = require('express');
    const { once } = require('node:events');
    const { observe } = require('../services/securityMonitor');
    const { req, login, user } = fixture(t,'admin','Admin');
    user.usuarioid = 2001;
    await login();
    const events = [];
    t.mock.method(console, 'error', line => {
        const item = JSON.parse(line);
        if (item.event === 'admin_operation') events.push(item);
    });
    const app = express();
    app.use(observe, express.json(), (request, response, next) => {
        request.audience = 'admin';
        next();
    }, gates.authMiddleware);
    app.post('/confirm', confirm);
    app.post('/editar/:id', sensitive('Editar rol'), (request, response) => response.sendStatus(422));
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const post = (path, body, proof) => fetch('http://127.0.0.1:' + server.address().port + path, {
        method:'POST', body:JSON.stringify(body),
        headers:{ ...req.headers, 'Content-Type':'application/json',
            ...(proof ? {'X-MindFest-Confirmation':proof} : {}) }
    });
    const edit = proof => post('/editar/42?dato=privado', {nombre:'privado'}, proof);
    const start = await edit();
    assert.equal(start.status,428);
    const { challenge } = await start.json();
    assert.equal((await post('/confirm',{challenge, password:'privado'})).status,403);
    const accepted = await post('/confirm',{challenge,password});
    assert.equal(accepted.status,200);
    const { proof } = await accepted.json();
    assert.equal((await edit(proof)).status,422);
    assert.equal((await edit(proof)).status,409);
    const other = await edit();
    assert.equal(other.status,428);
    assert.deepEqual(events.map(e => [e.stage,e.status]), [
        ['challenge',428],['confirmation',403],['confirmation',200],
        ['execution',422],['authorization',409],['challenge',428]
    ]);
    assert.equal(events[0].requestId,start.headers.get('X-Request-Id'));
    assert.match(events[0].operationId,/^[a-f0-9]{32}$/);
    assert.ok(events.slice(0,5).every(e => e.operationId === events[0].operationId));
    assert.notEqual(events[5].operationId, events[0].operationId);
    assert.equal(new Set(events.map(e => e.requestId)).size,6);
    assert.ok(events.every(e => e.actorId === user.usuarioid && !e.interrupted));
    for (const value of [password,challenge,proof,req.headers.cookie,'privado']) {
        assert.ok(!JSON.stringify(events).includes(value));
    }
});

test('La confirmación pertenece a la sesión y a una sola operación', async t => {
    const { req,res,login,call } = fixture(t,'admin','Admin');
    await login();
    const first = req.headers.cookie;
    assert.equal(await call(gates.authMiddleware),204);
    const protect = sensitive('Actualizar empleado');
    req.get = key => req.headers[key];
    req.method = 'PUT';
    req.originalUrl = '/actualizar_empleado/42';
    const changes = { cargo:'Compras' };
    req.body = changes;
    assert.equal(await call(protect),428);
    const { challenge } = res.data;
    assert.equal(res.data.twoFactor,false);
    req.body = { challenge, password:'incorrecta' };
    assert.equal(await call(confirm),403);
    req.body = { challenge, password };
    assert.equal(await call(confirm),200);
    const { proof } = res.data;
    req.headers.cookie = '';
    req.body = { email:'test@example.test',password };
    await login();
    await call(gates.authMiddleware);
    req.headers['X-MindFest-Confirmation'] = proof;
    req.body = changes;
    assert.equal(await call(protect),409);
    req.headers.cookie = first;
    await call(gates.authMiddleware);
    req.body = { cargo:'Otro' };
    assert.equal(await call(protect),409);
    req.body = changes;
    req.originalUrl = '/actualizar_empleado/43';
    assert.equal(await call(protect),409);
    req.originalUrl = '/actualizar_empleado/42';
    let accepted = 0;
    const submit = () => protect(req,res,err => { if (err) throw err; accepted++; });
    await Promise.all([submit(), submit()]);
    assert.equal(accepted,1);
    assert.equal(await call(protect),409);
});

test('Con 2FA activo se requiere otro código y se limita la confirmación', async t => {
    const { req, res, login, call, user } = fixture(t,'admin','Admin');
    // Cada cuenta tiene su propio límite de cambios de 2FA.
    user.usuarioid = 1901;
    await login();
    await call(gates.authMiddleware);
    req.body = { password };
    await call(mfa.configurar2FA);
    const code = speakeasy.totp({secret:res.data.secret, encoding:'base32'});
    req.body = { token:code };
    assert.equal(await call(mfa.verificar2FA),200);
    req.body = { enabled:true };
    assert.equal(await call(mfa.cambiarEstado2FA),200);
    const recoveryCode = res.data.recoveryCodes[0];
    await call(gates.authMiddleware);
    req.get = key => req.headers[key];
    const protect = sensitive('Aprobar asiento');
    req.body = {};
    assert.equal(await call(protect),428);
    assert.equal(res.data.twoFactor,true);
    req.body = {challenge:res.data.challenge,password};
    assert.equal(await call(confirm),403);
    req.body.code = recoveryCode;
    assert.equal(await call(confirm),200);
    req.body = {};
    await call(protect);
    req.body = {challenge:res.data.challenge,password,code:recoveryCode};
    for (let i=0; i<5; i++) assert.equal(await call(confirm),403);
    assert.equal(await call(confirm),429);
});

test('El permiso temporal caduca y los clientes conservan el flujo de perfil', async t => {
    const { req,res,login,call } = fixture(t,'admin','Admin');
    await login();
    await call(gates.authMiddleware);
    req.get = key => req.headers[key];
    const protect = sensitive('Eliminar producto');
    req.body = {};
    assert.equal(await call(protect),428);
    req.body = {challenge:res.data.challenge,password};
    assert.equal(await call(confirm),200);
    req.headers['X-MindFest-Confirmation'] = res.data.proof;
    req.body = {};
    const now = Date.now();
    t.mock.method(Date,'now',()=>now+31000);
    assert.equal(await call(protect),409);
    req.audience = 'tienda';
    req.user = {rol:'Cliente'};
    assert.equal(await call(sensitive('Perfil',true)),204);
    assert.equal(await call(protect),403);
});

test('Los cambios sensibles conservan el rol antes de la confirmación', () => {
    const routes = ['empleados','financiero','ordenCompra','proveedor','producto','promocion',
        'cliente','categoria','usuarios','configuracion','nventa'];
    const expected = [9,5,5,3,5,4,3,1,1,6,1];
    for (const [i,name] of routes.entries()) {
        const guarded = require('../routes/'+name).stack.filter(({route}) =>
            route?.stack.some(layer=>layer.handle.name==='requireConfirmation'));
        assert.equal(guarded.length,expected[i],name);
        for (const {route} of guarded) {
            assert.ok([gates.authMiddleware,gates.adminOrCustomer,gates.purchasing].includes(route.stack[0].handle));
            assert.equal(route.stack.at(-2).handle.name,'requireConfirmation');
        }
    }
});
