const helmet = require('helmet');
const cors = require('cors');
const { Server } = require('socket.io');
const {behindProxy,clientAddress,requireProxy} = require('./https');
const proxied = behindProxy();
const { origins, current, limit, throttled, shared, connections, live } = require('./session');
const { obtenerPortada } = require('./uploadsMiddleware');

const corsOptions = {
    origin: origins,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-MindFest', 'X-MindFest-Confirmation']
};

const headers = helmet({
    strictTransportSecurity: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains:false } : false,
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
    contentSecurityPolicy: {
        useDefaults: false,
        directives: {
            defaultSrc: ["'none'"], baseUri: ["'none'"],
            frameAncestors: ["'none'"], formAction: ["'none'"]
        }
    }
});

async function requestLimits(req, res, next) {
    const reading = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (!await limit('http:' + req.ip, 600, 60000) ||
        (!reading && !await limit('write:' + req.ip, 120, 60000))) {
        res.set('Retry-After', '60');
        return throttled(res);
    }
    next();
}

function protectHttp(app) {
    if (proxied) {
        app.set('trust proxy', address => address === '127.0.0.1');
        app.use(requireProxy);
    }
    app.use(headers);
    app.use((req,res,next) => requestLimits(req,res,next).catch(next));
    app.use((req, res, next) => {
        const origin = req.get('origin');
        if (origin && !origins.includes(origin)) return res.sendStatus(403);
        next();
    });
    app.use(cors(corsOptions));
    app.get('/uploads/productos/:portada', obtenerPortada);
}

function protectedSocket(server) {
    const io = new Server(server, {
        cors: { ...corsOptions, methods: ['GET', 'POST'] },
        maxHttpBufferSize: 16384,
        connectTimeout: 10000,
        allowRequest: (req, done) => {
            if (!origins.includes(req.headers.origin)) return done(null, false);
            const address = clientAddress(req,proxied);
            if (!address) return done(null,false);
            Promise.resolve(limit('handshake:' + address, 60, 60000))
                .then(ok => done(null,ok), () => done(null,false));
        }
    });
    if (proxied) io.engine.use(requireProxy);
    io.engine.use(headers);
    io.use(async (socket, next) => {
        try {
            const session = await current(socket.request, false);
            if (!session || session.user.requiresEnrollment || socket.conn.readyState !== 'open') return next(new Error('Sesión inválida'));
            if (shared && !await shared.lease(session.id, socket.id)) return next(new Error('Demasiadas conexiones'));
            const local = connections(session.id);
            if (local.size >= 8) return next(new Error('Demasiadas conexiones'));
            const disconnect = () => socket.disconnect(true);
            local.add(disconnect);
            socket.data.sid = session.id;
            const cleanup = () => {
                if (!local.delete(disconnect)) return;
                if (!local.size) live.delete(session.id);
                if (shared) shared.release(session.id, socket.id).catch(() => {});
            };
            if (socket.conn.readyState !== 'open') { cleanup(); return next(new Error('Conexión cerrada')); }
            socket.conn.once('close', cleanup);
            socket.once('disconnect', cleanup);
            socket.data.user = { id: session.user.id, rol: session.user.rol };
            next();
        } catch { next(new Error('Sesión inválida')); }
    });

    io.on('connection', socket => {
        const { id, rol } = socket.data.user;
        if (rol === 'Admin') socket.join('admin-room');
        if (rol === 'Cliente') socket.join('cart:' + id);
        // Los clientes solo reciben avisos. Las mutaciones pasan por la API.
        socket.use(() => socket.disconnect(true));
        const timer = setInterval(async () => {
            try {
                if (!await current(socket.request, false) ||
                    (shared && !await shared.lease(socket.data.sid, socket.id))) socket.disconnect(true);
            } catch { socket.disconnect(true); }
        }, 30000);
        socket.once('disconnect', () => clearInterval(timer));
    });
    return io;
}

module.exports = { protectHttp, protectedSocket, requestLimits };
