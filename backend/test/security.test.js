const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt-nodejs');
const speakeasy = require('speakeasy');

process.env.NODE_ENV = 'test';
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
    t.mock.method(pool, 'query', async (query, args) => {
        if (query.includes('FROM usuario u')) return { rows: [{ ...user }] };
        if (query.includes('SET two_factor_enabled')) {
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

test('El navegador recibe una cookie HttpOnly y un perfil sin credenciales', async t => {
    const { req, res, login, call } = fixture(t);
    assert.equal(await login(), 200);
    assert.ok(res.data.success);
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
    await call(mfa.configurar2FA);
    const secret = res.data.secret;
    req.body = { enabled: true };
    assert.equal(await call(mfa.cambiarEstado2FA), 400);
    const code = speakeasy.totp({ secret, encoding: 'base32' });
    req.body = { token: code };
    assert.equal(await call(mfa.verificar2FA), 200);
    req.body = { enabled: true };
    assert.equal(await call(mfa.cambiarEstado2FA), 200);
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
    req.body.code = code;
    assert.equal(await call(mfa.cambiarEstado2FA), 200);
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
    let token;
    const recovery = require('../controllers/recovery')('tienda', {
        sendMail: async ({ text }) => { token = new URL(text.split('\n')[1]).searchParams.get('token'); }
    });
    await call(recovery.solicitarRestablecimiento);
    assert.ok(token);
    const query = pool.query;
    pool.query = async (sql, args) => {
        if (!sql.startsWith('UPDATE usuario SET password')) return query(sql, args);
        user.password = args[0];
        return { rowCount: 1 };
    };
    try {
        req.body = { token, newPassword: randomBytes(18).toString('hex') };
        req.audience = 'admin';
        assert.equal(await call(require('../controllers/recovery')('admin').restablecerPassword), 400);
        req.audience = 'tienda';
        assert.equal(await call(recovery.restablecerPassword), 200);
        assert.equal(res.data.success, true);
        assert.equal(await call(recovery.restablecerPassword), 400);
        assert.equal(await call(gates.signedIn), 401);
    } finally { pool.query = query; }
});
