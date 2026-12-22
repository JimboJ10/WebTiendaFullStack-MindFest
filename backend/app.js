const express = require('express');
require('dotenv').config();
const cors = require('cors');
const { current, browserSession, logout, origins, limit, throttled } = require('./middlewares/session');
const path = require('path');
const http = require('http');
const multer = require('multer');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const port = process.env.PORT || 3000;
const corsOptions = { origin: origins, credentials: true };
const io = new Server(server, {
    cors: corsOptions,
    allowRequest: (req, done) => done(null, origins.includes(req.headers.origin))
});
app.set('io', io);

// El servidor asigna salas, nunca acepta un rol enviado por el navegador.
io.on('connection', async socket => {
    try {
        const session = await current(socket.request);
        if (!session) return socket.disconnect(true);
        const { user } = session;
        if (user.rol === 'Admin') socket.join('admin-room');
        if (user.rol === 'Cliente') socket.join('cart:' + user.id);
        if (!socket.connected) return;
        const disconnect = () => socket.disconnect(true);
        session.state.connections.add(disconnect);
        const timer = setInterval(async () => {
            try {
                if (!await current(socket.request, false)) socket.disconnect(true);
            } catch { socket.disconnect(true); }
        }, 30000);
        socket.once('disconnect', () => {
            clearInterval(timer);
            session.state.connections.delete(disconnect);
        });
    } catch { socket.disconnect(true); }
});

app.disable('x-powered-by');
app.use(cors(corsOptions));
app.use('/uploads/productos', express.static(path.join(__dirname, 'uploads/productos')));
app.use(browserSession);
app.use((req, res, next) => {
    res.set('Referrer-Policy', 'no-referrer');
    next();
});
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
// Última barrera contra la serialización accidental de credenciales.
app.set('json replacer', (key, value) =>
    /^(password|two_factor_secret|password_hash|stack|debug)$/i.test(key) ? undefined : value);

app.get('/session', async (req, res, next) => {
    try {
        const session = await current(req);
        res.json({ usuario: session?.user || null });
    } catch (err) { next(err); }
});
app.post('/logout', logout);
app.post('/logout-all', require('./middlewares/authMiddleware').signedIn, (req, res) => {
    require('./middlewares/session').revokeUser(req.user.id);
    logout(req, res);
});
app.post(['/validar_codigo/:codigo', '/aplicar_automatica'], async (req, res, next) => {
    try {
        const session = await current(req);
        req.body.usuario_id = session?.user.rol === 'Cliente' ? session.user.id : null;
        next();
    } catch (err) { next(err); }
});
app.post(['/register', '/forgot-password', '/solicitar-restablecimiento-1', '/reset-password', '/restablecer-password-1'],
    (req, res, next) => limit('public:' + req.path + ':' + req.ip, 8, 900000) ? next() : throttled(res));

// Registrar las rutas
app.use(require('./routes/usuarios'));
app.use(require('./routes/auth'));
app.use(require('./routes/clienteAuth'));
app.use(require('./routes/user'));
app.use(require('./routes/cliente'));
app.use(require('./routes/producto'));
app.use(require('./routes/categoria'));
app.use(require('./routes/carrito'));
app.use(require('./routes/nventa'));
app.use(require('./routes/admin'));
app.use(require('./routes/2fa'));
app.use(require('./routes/proveedor'));
app.use(require('./routes/ordenCompra'));
app.use(require('./routes/financiero'));
app.use(require('./routes/reportes'));
app.use(require('./routes/empleados'));
app.use(require('./routes/promocion'));
app.use(require('./routes/configuracion'));

app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err instanceof multer.MulterError ? 400 : [400, 413].includes(err.status) ? err.status : 500;
    console.error('Error de solicitud', status);
    res.status(status).json({ error: status === 500 ? 'Error interno del servidor' : 'Solicitud inválida' });
});

server.listen(port, process.env.API_HOST || undefined, () => {
    console.log("Puerto ==> ", port);
});
