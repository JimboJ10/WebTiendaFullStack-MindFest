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

const { devices, removeDevice } = require('../middlewares/session');
router.get('/2fa/sesiones', signedIn, devices);
router.delete('/2fa/sesiones/:device', signedIn, removeDevice);

module.exports = router;
