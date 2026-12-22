const express = require('express');
const router = express.Router();
const { 
    configurar2FA,
    verificar2FA,
    cambiarEstado2FA,
    obtenerEstado2FA
} = require('../controllers/2faController');
const { signedIn } = require('../middlewares/authMiddleware');

router.post('/2fa/configurar', signedIn, configurar2FA);
router.post('/2fa/verificar', signedIn, verificar2FA);
router.post('/2fa/cambiar-estado', signedIn, cambiarEstado2FA);
router.get('/2fa/estado/:email', signedIn, obtenerEstado2FA);

module.exports = router;