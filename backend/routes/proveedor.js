const { sensitive } = require('../middlewares/confirmation');
const { Router } = require('express');
const router = Router();

const {
    listarProveedores,
    obtenerProveedor,
    registrarProveedor,
    actualizarProveedor,
    eliminarProveedor,
    obtenerProductosProveedor,
    obtenerEstadisticasProveedor
} = require('../controllers/proveedorController');

const { purchasing } = require('../middlewares/authMiddleware');

// Rutas para gestión de proveedores
router.get('/listar_proveedores', purchasing, listarProveedores);
router.get('/obtener_proveedor/:id', purchasing, obtenerProveedor);
router.post('/registrar_proveedor', purchasing, sensitive('Registrar proveedor'), registrarProveedor);
router.put('/actualizar_proveedor/:id', purchasing, sensitive('Modificar proveedor'), actualizarProveedor);
router.delete('/eliminar_proveedor/:id', purchasing, sensitive('Eliminar proveedor'), eliminarProveedor);
router.get('/productos_proveedor/:id', purchasing, obtenerProductosProveedor);
router.get('/estadisticas_proveedor/:id', purchasing, obtenerEstadisticasProveedor);

module.exports = router;