const { Router } = require('express');
const router = Router();
const { 
    kpi_ganancias_mensuales_admin,
    obtener_metricas_generales,
    obtener_grafico_ventas,
    obtener_productos_mas_vendidos,
    obtener_categorias_mas_vendidas,
    obtener_actividad_reciente,
    obtener_productos_stock_bajo,
    obtener_resumen_ventas_hoy

 } = require('../controllers/adminController');
const { authMiddleware } = require('../middlewares/authMiddleware');
router.get('/admin/seguridad/estado', authMiddleware, require('../services/operations').dashboard);

router.get('/kpi-ganancias-mensuales', authMiddleware, kpi_ganancias_mensuales_admin);
router.get('/metricas_generales', authMiddleware, obtener_metricas_generales);
router.get('/grafico_ventas/:periodo', authMiddleware, obtener_grafico_ventas);
router.get('/productos_mas_vendidos/:limite', authMiddleware, obtener_productos_mas_vendidos);
router.get('/categorias_mas_vendidas', authMiddleware, obtener_categorias_mas_vendidas);
router.get('/actividad_reciente/:limite', authMiddleware, obtener_actividad_reciente);
router.get('/productos_stock_bajo', authMiddleware, obtener_productos_stock_bajo);
router.get('/resumen_ventas_hoy', authMiddleware, obtener_resumen_ventas_hoy);


module.exports = router;
