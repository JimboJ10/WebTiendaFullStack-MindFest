const { Router } = require('express');
const router = Router();

const { 
    cambiarPassword, 
    solicitarRestablecimiento, 
    restablecerPassword 
} = require('../controllers/userController');

const { authMiddleware } = require('../middlewares/authMiddleware');

// Rutas para gestión de usuarios autenticados
router.post('/cambiar-password-1', authMiddleware, cambiarPassword);
router.post('/solicitar-restablecimiento-1', solicitarRestablecimiento);
router.post('/restablecer-password-1', restablecerPassword);

module.exports = router;