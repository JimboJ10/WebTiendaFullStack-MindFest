const { sensitive } = require('../middlewares/confirmation');
const { Router } = require('express');
const router = Router();
const { registrarProducto, listarProductos, obtenerPortada, actualizarProducto, eliminarProducto, 
    listarInventarioProducto, eliminarInventarioProducto, registrarInventarioProducto, obtenerProductoPorTitulo,
    obtenerReviewProductoPublico, buscarProductos, obtenerProducto, obtenerProveedoresActivos, verificar_stock_minimo
} = require('../controllers/productoController');
const { authMiddleware, purchasing } = require('../middlewares/authMiddleware');
const { uploadCover } = require('../middlewares/uploadsMiddleware');

// Ruta endpoint para registrar producto
router.post('/registrar_producto', authMiddleware, uploadCover, sensitive('Registrar producto'), registrarProducto);

// Ruta endpoint para listar productos
router.get('/listar_productos', purchasing, listarProductos);

router.get('/listar_productos_clientes', listarProductos);

// Ruta endpoint para obtener portada
router.get('/obtener_portada/:portada', obtenerPortada);

// Ruta para obtener un producto por ID
router.get('/obtener_producto/:id', obtenerProducto);

// Ruta para actualizar un producto
router.put('/actuaizar_producto/:id', authMiddleware, uploadCover, sensitive('Modificar producto'), actualizarProducto);

// Ruta para eliminar un producto
router.delete('/eliminar_producto/:id', authMiddleware, sensitive('Eliminar producto'), eliminarProducto);

router.get('/listar_inventario_producto/:id', authMiddleware, listarInventarioProducto);

router.delete('/eliminar_inventario_producto/:id', authMiddleware, sensitive('Eliminar registro de inventario'), eliminarInventarioProducto);

router.post('/registrar_inventario_producto', authMiddleware, sensitive('Registrar inventario'), registrarInventarioProducto);

router.get('/obtener_producto_por_titulo/:titulo', obtenerProductoPorTitulo);

router.get('/obtener_review_producto_publico/:productoid', obtenerReviewProductoPublico);

router.get('/buscar_productos', buscarProductos);

router.get('/proveedores_activos', purchasing, obtenerProveedoresActivos);

router.get('/productos/verificar_stock_minimo', purchasing, verificar_stock_minimo);

module.exports = router;
