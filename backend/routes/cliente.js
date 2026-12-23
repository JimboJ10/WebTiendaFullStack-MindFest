const { sensitive } = require('../middlewares/confirmation');
const { Router } = require('express');
const router = Router();

const { 
    listarClientes, registrarCliente, obtenerCliente, actualizarCliente, eliminarCliente, obtenerClienteConRol, 
    cambiarPassword, registroDireccionCliente, obtenerDireccionesCliente, cambiarDireccionPrincipalCliente, 
    obtenerDireccionPrincipalCliente, listarDirecciones, obtenerOrdenesCliente, obtenerDetallesCliente, emitirReviewProductoCliente,
    obtenerReviewProductoCliente, obtenerReviewCliente, 
} = require('../controllers/clienteController');
const { authMiddleware, customer, adminOrCustomer, ownId, ownerBody, owns } = require('../middlewares/authMiddleware');

// Ruta endpoint para listar clientes
router.get('/listar_clientes/:tipo/:filtro?', authMiddleware, listarClientes);

// Ruta endpoint para registrar cliente
router.post('/registrar_cliente', authMiddleware, sensitive('Registrar cliente'), registrarCliente);

// Ruta endpoint para obtener cliente por ID
router.get('/obtener_cliente/:id', authMiddleware, owns('client'), obtenerCliente);

// Ruta endpoint para actualizar cliente
router.put('/actualizar_cliente/:id', adminOrCustomer, ownId, owns('client'), sensitive('Modificar cuenta de cliente', true), actualizarCliente);

router.post('/cambiar_password/:id', customer, ownId, cambiarPassword);

// Ruta endpoint para eliminar cliente
router.delete('/eliminar_cliente/:id', authMiddleware, owns('client'), sensitive('Eliminar cliente'), eliminarCliente);

// Ruta endpoint para obtener cliente con rol Cliente
router.get('/obtener_cliente_con_rol/:id', adminOrCustomer, ownId, obtenerClienteConRol);

// Ruta endpoint para registrar dirección del cliente
router.post('/registrar_direccion_cliente', customer, ownerBody, registroDireccionCliente);

router.get('/obtener_direcciones_cliente/:id', adminOrCustomer, ownId, obtenerDireccionesCliente);

router.post('/cambiarDireccionPrincipal', customer, ownerBody, owns('address'), cambiarDireccionPrincipalCliente);

router.get('/obtener_direccion_principal_cliente/:id', adminOrCustomer, ownId, obtenerDireccionPrincipalCliente);

router.get('/listar_direcciones', authMiddleware, listarDirecciones);

router.get('/obtener_ordenes_cliente/:id', adminOrCustomer, ownId, obtenerOrdenesCliente);

router.get('/obtener_detalles_cliente/:ventaid', adminOrCustomer, owns('sale'), obtenerDetallesCliente);

router.post('/emitir_review_producto_cliente', customer, ownerBody, emitirReviewProductoCliente);

router.get('/obtener_review_producto_cliente/:productoid', adminOrCustomer, obtenerReviewProductoCliente);

router.get('/obtener_review_cliente/:usuarioid', adminOrCustomer, ownId, obtenerReviewCliente);

module.exports = router;