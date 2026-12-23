const { sensitive } = require('../middlewares/confirmation');
const { Router } = require('express');
const router = Router();
const { authMiddleware } = require('../middlewares/authMiddleware');

const {
    listarPromociones,
    obtenerPromocion,
    crearPromocion,
    actualizarPromocion,
    eliminarPromocion,
    obtenerEstadisticasPromociones,
    validarCodigoPromocion,
    listarPromocionesPublicas,
    validarPromocionInternal,
    registrarUsoPromocion,
    verificarCodigoDisponible,
    obtenerHistorialUsos,
    aplicarPromocionAutomatica
} = require('../controllers/promocionController');

// ======================== RUTAS ADMIN ========================
router.get('/listar_promociones', authMiddleware, listarPromociones);
router.get('/obtener_promocion/:id', authMiddleware, obtenerPromocion);
router.post('/crear_promocion', authMiddleware, sensitive('Crear promoción'), crearPromocion);
router.put('/actualizar_promocion/:id', authMiddleware, sensitive('Modificar promoción'), actualizarPromocion);
router.delete('/eliminar_promocion/:id', authMiddleware, sensitive('Eliminar promoción'), eliminarPromocion);
router.get('/estadisticas_promociones', authMiddleware, obtenerEstadisticasPromociones);

// ======================== RUTAS TIENDA ========================
router.post('/validar_codigo/:codigo', validarCodigoPromocion);
router.get('/promociones_publicas', listarPromocionesPublicas);

// ======================== RUTAS ADICIONALES ========================
router.get('/verificar_codigo/:codigo', authMiddleware, verificarCodigoDisponible);
router.get('/historial_usos/:id', authMiddleware, obtenerHistorialUsos);
router.post('/registrar_uso', authMiddleware, sensitive('Registrar uso de promoción'), registrarUsoPromocion);
router.post('/aplicar_automatica', aplicarPromocionAutomatica);

module.exports = router;