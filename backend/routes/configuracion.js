const { sensitive } = require('../middlewares/confirmation');
const { Router } = require('express');
const router = Router();

const { 
    obtenerConfiguraciones,
    obtenerConfiguracionPorClave,
    actualizarConfiguraciones,
    obtenerCategorias,
    resetearConfiguracion,
    crearNotificacion,
    listarNotificaciones,
    marcarNotificacionLeida,
    obtenerNotificacionesUsuario,
    desactivarNotificacion,
    obtenerPoliticasPrecios,
    crearPoliticaPrecio,
    actualizarPoliticaPrecio,
    eliminarPoliticaPrecio,
    obtenerAuditoriaConfiguracion,
    obtenerEstadisticasAuditoria,
    validarConfiguraciones,
    exportarConfiguraciones,
    test_conexion
} = require('../controllers/configuracionController');
const { authMiddleware } = require('../middlewares/authMiddleware');

// ======================== RUTAS DE CONFIGURACIÓN DEL SISTEMA ========================

// 🔧 AGREGAR PREFIJO /configuracion/ a todas las rutas
router.get('/configuracion/test', authMiddleware, test_conexion);
router.get('/configuracion/obtener_configuraciones/:categoria?', authMiddleware, obtenerConfiguraciones);
router.get('/configuracion/obtener_categorias_configuracion', authMiddleware, obtenerCategorias);
router.get('/configuracion/obtener_configuracion_clave/:clave', authMiddleware, obtenerConfiguracionPorClave);
router.put('/configuracion/actualizar_configuraciones', authMiddleware, sensitive('Modificar la configuración'), actualizarConfiguraciones);
router.post('/configuracion/resetear_configuracion/:clave', authMiddleware, sensitive('Restablecer la configuración'), resetearConfiguracion);

// ======================== RUTAS DE NOTIFICACIONES DEL SISTEMA ========================
router.get('/configuracion/obtener_mis_notificaciones/:solo_no_leidas?', authMiddleware, obtenerNotificacionesUsuario);
router.get('/configuracion/listar_notificaciones/:tipo?/:categoria?', authMiddleware, listarNotificaciones);
router.post('/configuracion/crear_notificacion', authMiddleware, crearNotificacion);
router.put('/configuracion/marcar_notificacion_leida/:notificacionid', authMiddleware, marcarNotificacionLeida);
router.put('/configuracion/desactivar_notificacion/:notificacionid', authMiddleware, desactivarNotificacion);

// ======================== RUTAS DE POLÍTICAS DE PRECIOS ========================
router.get('/configuracion/obtener_politicas_precio', authMiddleware, obtenerPoliticasPrecios);
router.post('/configuracion/crear_politica_precio', authMiddleware, sensitive('Crear política de precios'), crearPoliticaPrecio);
router.put('/configuracion/actualizar_politica_precio/:politicaid', authMiddleware, sensitive('Modificar política de precios'), actualizarPoliticaPrecio);
router.delete('/configuracion/eliminar_politica_precio/:politicaid', authMiddleware, sensitive('Eliminar política de precios'), eliminarPoliticaPrecio);

// ======================== RUTAS DE AUDITORÍA ========================
router.get('/configuracion/obtener_auditoria_configuracion/:desde?/:hasta?/:limite?', authMiddleware, obtenerAuditoriaConfiguracion);
router.get('/configuracion/obtener_estadisticas_auditoria/:periodo?', authMiddleware, obtenerEstadisticasAuditoria);

// ======================== RUTAS DE UTILIDADES ========================
router.post('/configuracion/validar_configuraciones', authMiddleware, validarConfiguraciones);
router.get('/configuracion/exportar_configuraciones/:formato?/:categoria?', authMiddleware, sensitive('Exportar configuración'), exportarConfiguraciones);

module.exports = router;