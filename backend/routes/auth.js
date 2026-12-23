const { Router } = require('express');
const router = Router();

const { login } = require('../controllers/authController');
const { purchasing } = require('../middlewares/authMiddleware');

// Ruta endpoint para el login
router.post('/login',  login);

router.post('/admin/confirmar-operacion', purchasing,
    require('../middlewares/confirmation').confirm);

module.exports = router;
