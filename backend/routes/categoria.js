const { Router } = require('express');
const router = Router();
const { listarCategorias, registrarCategoria, obtenerCategoria, actualizarCategoria, eliminarCategoria } = require('../controllers/categoriaController');
const { authMiddleware } = require('../middlewares/authMiddleware');

// Ruta para listar todas las categorías (sin autenticación para que funcione el servicio)
router.get('/categorias', listarCategorias);

// Otras rutas con autenticación
router.post('/registrar_categoria', authMiddleware, registrarCategoria);
router.get('/obtener_categoria/:id', authMiddleware, obtenerCategoria);
router.put('/actualizar_categoria/:id', authMiddleware, actualizarCategoria);
router.delete('/eliminar_categoria/:id', authMiddleware, eliminarCategoria);

module.exports = router;