const { Router } = require('express');
const router = Router();

const { registrarVenta, ObtenerVentas, enviarCorreoCompraCliente, obtenerEstadosVenta, actualizarEstadoVenta } = require('../controllers/nventaController');
const { authMiddleware, customer, ownerBody, owns, adminOrCustomer } = require('../middlewares/authMiddleware');

router.post('/registrar_venta', customer, ownerBody, owns('address'), registrarVenta);
router.get('/obtener_ventas/:desde?/:hasta?', authMiddleware, ObtenerVentas);
router.post('/enviar_correo_compra/:ventaid', adminOrCustomer, owns('sale'), enviarCorreoCompraCliente);
router.get('/estados-venta', authMiddleware, obtenerEstadosVenta);
router.put('/venta-estado/:ventaid', authMiddleware, actualizarEstadoVenta);

module.exports = router;