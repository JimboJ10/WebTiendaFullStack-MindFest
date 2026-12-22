const { Router } = require('express');
const router = Router();
const { customer, ownId, ownerBody, owns } = require('../middlewares/authMiddleware');

const { agregarCarritoCliente, obtenerCarritoCliente, eliminarCarritoCliente, incrementarCantidadCarrito, decrementarCantidadCarrito } = require('../controllers/carritoController');

router.post('/agregarCarrito', customer, ownerBody, agregarCarritoCliente);
router.get('/obtenerCarrito/:id', customer, ownId, obtenerCarritoCliente);
router.delete('/eliminarCarrito/:id', customer, owns('cart'), eliminarCarritoCliente);

// Ruta para incrementar la cantidad de un producto en el carrito
router.put('/carrito/incrementar/:id', customer, owns('cart'), incrementarCantidadCarrito);
// Ruta para decrementar la cantidad de un producto en el carrito
router.put('/carrito/decrementar/:id', customer, owns('cart'), decrementarCantidadCarrito);
module.exports = router;