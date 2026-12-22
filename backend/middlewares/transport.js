const helmet = require('helmet');
const cors = require('cors');
const { Server } = require('socket.io');
const { origins, current, limit, throttled } = require('./session');
const { obtenerPortada } = require('./uploadsMiddleware');

const corsOptions = {
    origin: origins,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-MindFest']
};

const headers = helmet({
    strictTransportSecurity: process.env.NODE_ENV === 'production' ? { maxAge: 31536000 } : false,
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

function requestLimits(req, res, next) {
    const reading = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (!limit('http:' + req.ip, 600, 60000) ||
        (!reading && !limit('write:' + req.ip, 120, 60000))) {
        res.set('Retry-After', '60');
        return throttled(res);
    }
    next();
}

function protectHttp(app) {
    app.use(headers);
    app.use(requestLimits);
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
        allowRequest: (req, done) => done(null, origins.includes(req.headers.origin) &&
            limit('handshake:' + req.socket.remoteAddress, 60, 60000))
    });
    io.engine.use(headers);
    io.use(async (socket, next) => {
        try {
            const session = await current(socket.request, false);
            if (!session || session.user.requiresEnrollment || socket.conn.readyState !== 'open') return next(new Error('Sesión inválida'));
            const { connections } = session.state;
            if (connections.size >= 8) return next(new Error('Demasiadas conexiones'));
            const disconnect = () => socket.disconnect(true);
            connections.add(disconnect);
            const cleanup = () => connections.delete(disconnect);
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
                if (!await current(socket.request, false)) socket.disconnect(true);
            } catch { socket.disconnect(true); }
        }, 30000);
        socket.once('disconnect', () => clearInterval(timer));
    });
    return io;
}

module.exports = { protectHttp, protectedSocket, requestLimits };
