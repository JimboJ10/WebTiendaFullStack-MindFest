const pool = require('../db/pool');
const { current } = require('./session');

const denied = res => res.status(403).json({ error: 'Acceso no autorizado' });

function permit(...roles) {
    return async (req, res, next) => {
        try {
            const session = await current(req);
            if (!session) return res.status(401).json({ error: 'Inicia sesión nuevamente' });
            req.user = session.user;
            if (req.user.requiresEnrollment && !req.path.startsWith('/2fa/') && req.path !== '/logout-all') return denied(res);
            if (!roles.includes(req.user.rol)) return denied(res);
            req.sessionState = session.state;
            next();
        } catch (err) { next(err); }
    };
}

const authMiddleware = permit('Admin');
const purchasing = permit('Admin', 'Encargado de Compras');
const customer = permit('Cliente');
const signedIn = permit('Admin', 'Encargado de Compras', 'Cliente');
const adminOrCustomer = permit('Admin', 'Cliente');

function ownId(req, res, next) {
    const id = req.params.id ?? req.params.usuarioid;
    if (req.user.rol !== 'Admin' && String(id) !== String(req.user.id)) return denied(res);
    next();
}

function ownerBody(req, res, next) {
    if (!req.body || (req.body.usuarioid != null && String(req.body.usuarioid) !== String(req.user.id))) {
        return denied(res);
    }
    req.body.usuarioid = req.user.id;
    next();
}

const ownershipQueries = {
    sale: 'SELECT 1 FROM venta WHERE ventaid = $1 AND usuarioid = $2',
    address: 'SELECT 1 FROM direccion WHERE direccionid = $1 AND usuarioid = $2',
    cart: 'SELECT 1 FROM carrito WHERE carritoid = $1 AND usuarioid = $2',
    client: "SELECT 1 FROM rol_usuario ru JOIN rol r ON r.rolid=ru.rolid WHERE ru.usuarioid=$1 AND r.nombre='Cliente'"
};

function owns(resource) {
    return async (req, res, next) => {
        try {
            if (resource === 'sale' && req.user.rol === 'Admin') return next();
            const id = resource === 'address' ? req.body.direccionid : req.params.ventaid ?? req.params.id;
            if (!/^[1-9]\d{0,9}$/.test(String(id))) return denied(res);
            const args = resource === 'client' ? [id] : [id, req.user.id];
            const result = await pool.query(ownershipQueries[resource], args);
            if (!result.rowCount) return denied(res);
            next();
        } catch (err) { next(err); }
    };
}

module.exports = { authMiddleware, purchasing, customer, signedIn, adminOrCustomer, ownId, ownerBody, owns };
