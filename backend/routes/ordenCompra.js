const { sensitive } = require('../middlewares/confirmation');
const { Router } = require('express');
const router = Router();

const {
    listarOrdenesCompra,
    obtenerOrdenCompra,
    crearOrdenCompra,
    actualizarOrdenCompra,
    cambiarEstadoOrden,
    recibirProductos,
    cancelarOrdenCompra,
    obtenerEstadisticasOrdenes,
    obtenerEstadosOrden
} = require('../controllers/ordenCompraController');

const { purchasing } = require('../middlewares/authMiddleware');

// Rutas para gestión de órdenes de compra
router.get('/listar_ordenes_compra', purchasing, listarOrdenesCompra);
router.get('/obtener_orden_compra/:id', purchasing, obtenerOrdenCompra);
router.post('/crear_orden_compra', purchasing, sensitive('Crear orden de compra'), crearOrdenCompra);
router.put('/actualizar_orden_compra/:id', purchasing, sensitive('Actualizar orden de compra'), actualizarOrdenCompra);
router.put('/cambiar_estado_orden/:id', purchasing, sensitive('Cambiar estado de compra'), cambiarEstadoOrden);
router.post('/recibir_productos/:id', purchasing, sensitive('Recibir productos'), recibirProductos);
router.put('/cancelar_orden_compra/:id', purchasing, sensitive('Cancelar orden de compra'), cancelarOrdenCompra);
router.get('/estadisticas_ordenes_compra', purchasing, obtenerEstadisticasOrdenes);
router.get('/estados_orden_compra', purchasing, obtenerEstadosOrden);

module.exports = router;