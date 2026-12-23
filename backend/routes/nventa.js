const { sensitive } = require('../middlewares/confirmation');
const { Router } = require('express');
const router = Router();

const { ObtenerVentas, enviarCorreoCompraCliente, obtenerEstadosVenta } = require('../controllers/nventaController');
const { authMiddleware, customer, owns, adminOrCustomer } = require('../middlewares/authMiddleware');

const checkout = require('../controllers/checkoutController');
router.get('/pagos/configuracion', customer, checkout.configuration);
router.post('/pagos/orden', customer, owns('address'), checkout.create);
router.post('/registrar_venta', customer, checkout.confirm);
router.get('/obtener_ventas/:desde?/:hasta?', authMiddleware, ObtenerVentas);
router.post('/enviar_correo_compra/:ventaid', adminOrCustomer, owns('sale'), enviarCorreoCompraCliente);
router.get('/estados-venta', authMiddleware, obtenerEstadosVenta);
router.put('/venta-estado/:ventaid', authMiddleware, sensitive('Cambiar estado de venta'), checkout.updateStatus);

module.exports = router;
