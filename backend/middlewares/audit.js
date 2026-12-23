const pool = require('../db/pool');

// Usar la plantilla de Express evita guardar correos, códigos y tokens de la URL.
function audit(req, res, next) {
    if (req.method === 'OPTIONS') return next();
    res.once('finish', () => {
        const read = ['GET', 'HEAD'].includes(req.method);
        if (res.statusCode === 429 || (!req.route && res.statusCode < 500)) return;
        if (read && res.statusCode < 400 && (!req.user || req.user.rol === 'Cliente')) return;
        const route = typeof req.route?.path === 'string' ? req.route.path : 'sin_ruta';
        const target = res.locals.auditResource ?? req.params?.id;
        pool.query(
            'INSERT INTO seguridad.eventos (metodo, ruta, usuario_id, rol, recurso_id, estado) ' +
            'VALUES ($1, $2, $3, $4, $5, $6)',
            [req.method, route, req.user?.id, req.user?.rol,
                /^\d{1,15}$/.test(target) ? target : null, res.statusCode]
        ).catch(() => require('../services/securityMonitor').report('audit_write_failed'));
    });
    next();
}

module.exports = audit;
