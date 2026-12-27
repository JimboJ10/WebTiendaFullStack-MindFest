const express = require('express');
require('dotenv').config({ quiet: true });
const { current, browserSession, logout, origins, limit, throttled } = require('./middlewares/session');
const { protectHttp, protectedSocket } = require('./middlewares/transport');
const audit = require('./middlewares/audit');
const http = require('http');
const app = express();
const server = http.createServer(app);
const port = process.env.PORT || 3000;
server.requestTimeout = 60000;
server.headersTimeout = 15000;
app.set('io', protectedSocket(server));
const securityMonitor = require('./services/securityMonitor');
securityMonitor.checkAlerts();
app.use(securityMonitor.observe);
protectHttp(app);
app.use(audit);
// Única entrada servidor a servidor. La firma se valida contra PayPal.
app.post('/pagos/paypal/webhook', require('./services/paypalEvents').parse, require('./controllers/checkoutController').webhook);
app.use(browserSession);
app.use(express.json({ limit: '100kb' }));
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
app.post('/logout-all', require('./middlewares/authMiddleware').signedIn, async (req, res, next) => {
    try {
        await require('./middlewares/session').revokeUser(req.user.id);
        await logout(req, res, next);
    } catch (err) { next(err); }
});
app.post(['/validar_codigo/:codigo', '/aplicar_automatica'], async (req, res, next) => {
    try {
        const session = await current(req);
        req.user = session?.user;
        req.body.usuario_id = session?.user.rol === 'Cliente' ? session.user.id : null;
        next();
    } catch (err) { next(err); }
});
app.post(['/register', '/forgot-password', '/solicitar-restablecimiento-1', '/reset-password', '/restablecer-password-1'],
    (req, res, next) => Promise.resolve(limit('public:' + req.path.toLowerCase().replace(/\/$/, '') + ':' + req.ip, 8, 900000)).then(ok => ok ? next() : throttled(res)).catch(next));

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
    if (err.status === 503) return res.status(503).json({ error: 'Servicio temporalmente no disponible' });
    const status = [400, 409, 413].includes(err.status) ? err.status : 500;
    console.error('Error de solicitud', status);
    res.status(status).json({ error: status === 500 ? 'Error interno del servidor' : 'Solicitud inválida' });
});

async function start() {
    const pool = require('./db/pool');
    const { rows } = await pool.query(`
        SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
            OR has_database_privilege(current_database(), 'CREATE')
            OR has_schema_privilege('public', 'CREATE')
            OR has_schema_privilege('seguridad', 'CREATE')
            OR has_table_privilege('seguridad.eventos', 'UPDATE, DELETE, TRUNCATE')
            OR has_table_privilege('seguridad.cambios', 'INSERT, UPDATE, DELETE, TRUNCATE')
            OR has_table_privilege('usuario', 'TRUNCATE')
            OR NOT has_table_privilege('pago_orden', 'INSERT')
            OR pg_has_role('pg_read_all_data', 'MEMBER')
            OR pg_has_role('pg_write_all_data', 'MEMBER')
            OR NOT has_column_privilege('seguridad.eventos', 'metodo', 'INSERT') AS unsafe
        FROM pg_roles WHERE rolname = current_user`);
    if (rows[0]?.unsafe !== false) throw new Error('Permisos de base de datos inválidos');
    await require('./services/factor').initialize();
    const { shared } = require('./middlewares/session');
    if (shared) {
        await shared.connect();
        console.log('Redis conectado');
        require('./services/securityMonitor').info('redis_ready');
    }
    else if (process.env.NODE_ENV === 'production') require('./services/securityMonitor').report('local_sessions');
    server.listen(port, process.env.API_HOST || undefined, () => {
        console.log('Puerto ==> ', port);
        if (process.env.NODE_ENV !== 'test') require('./services/operations').start(pool,shared);
    });
}

start().catch(async () => {
    console.error('Comprueba Redis, la conexión, los permisos y MFA_ENCRYPTION_KEY y las migraciones de db (security, checkout, identity)');
    try { await securityMonitor.startupFailure(); }
    finally { process.exit(1); }
});
