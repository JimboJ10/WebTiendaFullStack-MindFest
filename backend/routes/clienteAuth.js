const { Router } = require('express');
const router = Router();

const { loginCliente } = require('../controllers/clienteAuthController');

// Ruta de login específica para clientes de la tienda
router.post('/login-cliente', loginCliente);

module.exports = router;