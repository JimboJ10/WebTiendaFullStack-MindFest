const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const http = require('node:http');
const express = require('express');
const sharp = require('sharp');
const { io } = require('socket.io-client');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.FRONTEND_URL = 'http://localhost:4400';
process.env.ADMIN_FRONTEND_URL = 'http://localhost:4300';
const pool = require('../db/pool');
const session = require('../middlewares/session');
const { protectedSocket, protectHttp, requestLimits } = require('../middlewares/transport');
const { uploadCover, encodeCover } = require('../middlewares/uploadsMiddleware');
const audit = require('../middlewares/audit');

async function serve(t, app, sockets = false) {
    const server = http.createServer(app);
    const hub = sockets && protectedSocket(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
        if (hub) hub.close();
        server.close();
        server.closeAllConnections();
    });
    return { hub, url: 'http://127.0.0.1:' + server.address().port };
}

test('Helmet y CORS admiten las dos aplicaciones, sin comodines', async t => {
    const app = express();
    protectHttp(app);
    app.get('/', (req, res) => res.sendStatus(200));
    const { url } = await serve(t, app);
    for (const origin of session.origins) {
        const result = await fetch(url, { headers: { origin } });
        assert.equal(result.status, 200);
        assert.equal(result.headers.get('access-control-allow-origin'), origin);
        assert.equal(result.headers.get('access-control-allow-credentials'), 'true');
        assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(result.headers.get('strict-transport-security'),null);
        assert.match(result.headers.get('content-security-policy'), /frame-ancestors 'none'/);
        assert.equal(result.headers.get('x-powered-by'), null);
        const preflight = await fetch(url, { method: 'OPTIONS', headers: {
            origin, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'X-MindFest'
        } });
        assert.equal(preflight.status, 204);
        assert.match(preflight.headers.get('access-control-allow-headers'), /X-MindFest/i);
    }
    const foreign = await fetch(url, { headers: { origin: 'https://example.test' } });
    assert.equal(foreign.status, 403);
    assert.equal(foreign.headers.get('access-control-allow-origin'), null);
    assert.equal((await fetch(url + '/uploads/productos/archivo.txt')).status, 404);
});

test('El límite de escritura mantiene consultas disponibles y separa IP', async () => {
    let accepted = 0;
    const next = () => accepted++;
    const res = {
        set(key, value) { assert.equal(key, 'Retry-After'); assert.equal(value, '60'); },
        status(code) { assert.equal(code, 429); return this; },
        json() {}
    };
    for (let i = 0; i < 121; i++) await requestLimits({ ip: 'test-A', method: 'POST' }, res, next);
    assert.equal(accepted, 120);
    await requestLimits({ ip: 'test-A', method: 'GET' }, res, next);
    await requestLimits({ ip: 'test-B', method: 'POST' }, res, next);
    assert.equal(accepted, 122);
});

const photo = () => sharp({ create: { width: 16, height: 16, channels: 3, background: 'white' } });

test('Las portadas válidas se recodifican sin EXIF. Se rechazan datos corruptos o inconsistentes', async () => {
    for (const format of ['gif', 'jpeg', 'webp', 'png']) {
        const buffer = await photo().withMetadata().toFormat(format).toBuffer();
        const output = await encodeCover({ buffer, mimetype: 'image/' + format });
        const metadata = await sharp(output).metadata();
        assert.equal(metadata.format, 'webp');
        assert.equal(metadata.exif, undefined);
    }
    await encodeCover({ buffer: await photo().jpeg().toBuffer(), mimetype: 'image/jpg' });
    await assert.rejects(encodeCover({ buffer: await photo().png().toBuffer(), mimetype: 'image/jpeg' }));
    await assert.rejects(encodeCover({ buffer: Buffer.from('texto'), mimetype: 'image/png' }));
});

test('Multer permite edición sin archivo y valida cantidad, tipo y tamaño antes de escribir', async t => {
    const app = express();
    app.post('/', (req, res, next) => { req.user = { id: 1 }; next(); },
        uploadCover, (req, res) => res.sendStatus(req.cover ? 201 : 204));
    const { url } = await serve(t, app);
    async function upload(...files) {
        const body = new FormData();
        body.append('titulo', 'demo');
        for (const file of files) body.append('portada', file, 'demo.png');
        return (await fetch(url, { method: 'POST', body })).status;
    }
    const png = new Blob([await photo().png().toBuffer()], { type: 'image/png' });
    assert.equal(await upload(), 204);
    assert.equal(await upload(png), 201);
    assert.equal(await upload(png, png), 400);
    assert.equal(await upload(new Blob(['texto'], { type: 'text/plain' })), 400);
    assert.equal(await upload(new Blob([Buffer.alloc(4194305)], { type: 'image/png' })), 413);
});

test('El registro conserva actor y plantilla sin datos del formulario, consulta o URL', async t => {
    const app = express();
    const events = [];
    t.mock.method(pool, 'query', async (sql, args) => events.push(args));
    app.use(audit);
    app.post('/accion/:codigo/:id', (req, res) => {
        req.user = { id: 8, rol: 'Admin' };
        res.sendStatus(204);
    });
    const { url } = await serve(t, app);
    await fetch(url + '/accion/privado/25?email=privado', { method: 'POST', body: 'privado' });
    assert.deepEqual(events, [['POST', '/accion/:codigo/:id', 8, 'Admin', '25', 204]]);
});

test('Socket.IO exige sesión y aísla salas, limita pestañas y desconecta al revocar', { timeout: 10000 }, async t => {
    const { url, hub } = await serve(t, express(), true);
    const user = { usuarioid: 71, email: 'local@example.test', rol: 'Cliente', password: 'demo' };
    t.mock.method(pool, 'query', async () => ({ rows: [user] }));
    const origin = process.env.FRONTEND_URL;
    const open = (cookie = '') => {
        const socket = io(url, { transports: ['websocket'], reconnection: false, forceNew: true,
            extraHeaders: { origin, cookie } });
        t.after(() => socket.disconnect());
        return socket;
    };
    const [error] = await once(open(), 'connect_error');
    assert.match(error.message, /Sesión inválida/);
    let cookie;
    await session.start({ audience: 'tienda', headers: { origin } }, {
        cookie(name, value) { cookie = name + '=' + value; }, json() {}
    }, user);
    const sockets = [];
    for (let i = 0; i < 8; i++) {
        const socket = open(cookie);
        await once(socket, 'connect');
        sockets.push(socket);
        const rooms = hub.sockets.sockets.get(socket.id).rooms;
        assert.deepEqual([...rooms].sort(), [socket.id, 'cart:71'].sort());
    }
    const [full] = await once(open(cookie), 'connect_error');
    assert.match(full.message, /Demasiadas/);
    const ended = once(sockets[0], 'disconnect');
    sockets[0].emit('evento-no-admitido');
    await ended;
    const rest = sockets.slice(1).map(socket => once(socket, 'disconnect'));
    await session.revokeUser(71);
    await Promise.all(rest);
    assert.equal(hub.sockets.sockets.size, 0);
});

test('Las notificaciones de ventas y carritos llegan únicamente a la sala correspondiente', { timeout: 10000 }, async t => {
    const { url, hub } = await serve(t, express(), true);
    const users = [
        { usuarioid: 13, rol: 'Admin' },
        { usuarioid: 24, rol: 'Cliente' },
        { usuarioid: 25, rol: 'Cliente' }
    ];
    t.mock.method(pool, 'query', async (sql, [id]) => ({
        rows: users.filter(user => user.usuarioid === id)
    }));
    const received = [];
    const sockets = [];
    for (const user of users) {
        const admin = user.rol === 'Admin';
        const origin = admin ? process.env.ADMIN_FRONTEND_URL : process.env.FRONTEND_URL;
        let cookie;
        await session.start({ audience: admin ? 'admin' : 'tienda', headers: { origin } }, {
            cookie(name, value) { cookie = name + '=' + value; }, json() {}
        }, user);
        const socket = io(url, { extraHeaders: { origin, cookie }, reconnection: false, forceNew: true });
        t.after(() => { socket.disconnect(); session.revokeUser(user.usuarioid); });
        const events = [];
        received.push(events);
        sockets.push(socket);
        socket.onAny(name => events.push(name));
        await once(socket, 'connect');
    }
    // El último aviso permite comprobar la secuencia completa sin esperas arbitrarias.
    const delivered = sockets.map(socket => once(socket, 'fin-prueba'));
    hub.to('admin-room').emit('nueva-venta');
    hub.to('cart:24').emit('new-carrito');
    hub.emit('fin-prueba');
    await Promise.all(delivered);
    assert.deepEqual(received, [
        ['nueva-venta', 'fin-prueba'], ['new-carrito', 'fin-prueba'], ['fin-prueba']
    ]);
});
