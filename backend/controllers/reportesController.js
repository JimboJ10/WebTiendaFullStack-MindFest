const pool = require('../db/pool');

// ======================== REPORTES DE VENTAS ========================

// Reporte de ventas por período
// En reportesController.js
const reporteVentasPeriodo = async (req, res) => {
    try {
        const { fecha_inicio, fecha_fin, tipo_reporte = 'detallado' } = req.query;
        
        let baseQuery = `
            SELECT 
                v.ventaid,
                v.nventa,
                v.fecha,
                v.subtotal,
                v.envioprecio,
                (v.subtotal + COALESCE(v.envioprecio, 0)) as total,
                u.nombres || ' ' || u.apellidos as cliente,
                u.email,
                ev.nombre as estado,
                COUNT(dv.productoid) as total_productos,
                SUM(dv.cantidad) as total_items
            FROM venta v
            JOIN usuario u ON v.usuarioid = u.usuarioid
            LEFT JOIN estado_venta ev ON v.estadoid = ev.estadoid
            LEFT JOIN detalleventa dv ON v.ventaid = dv.ventaid
        `;
        
        const params = [];
        let whereClause = ' WHERE 1=1';
        
        if (fecha_inicio) {
            whereClause += ` AND v.fecha >= $${params.length + 1}`;
            params.push(fecha_inicio + ' 00:00:00');
        }
        
        if (fecha_fin) {
            whereClause += ` AND v.fecha <= $${params.length + 1}`;
            params.push(fecha_fin + ' 23:59:59');
        }
        
        baseQuery += whereClause;
        baseQuery += ` GROUP BY v.ventaid, v.nventa, v.fecha, v.subtotal, v.envioprecio, u.nombres, u.apellidos, u.email, ev.nombre`;
        baseQuery += ` ORDER BY v.fecha DESC`;
        
        const ventas = await pool.query(baseQuery, params);
        
        // Calcular resumen
        const resumenQuery = `
            SELECT 
                COUNT(v.ventaid) as total_ventas,
                COALESCE(SUM(v.subtotal + COALESCE(v.envioprecio, 0)), 0) as total_facturado,
                COALESCE(AVG(v.subtotal + COALESCE(v.envioprecio, 0)), 0) as promedio_venta,
                COALESCE(SUM(dv.cantidad), 0) as total_productos_vendidos
            FROM venta v
            LEFT JOIN detalleventa dv ON v.ventaid = dv.ventaid
            ${whereClause}
        `;
        
        const resumen = await pool.query(resumenQuery, params);
        
        res.status(200).json({
            ventas: ventas.rows,
            resumen: resumen.rows[0]
        });
        
    } catch (err) {
        console.error('Error en reporte de ventas por período:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Reporte de ventas por producto
const reporteVentasProductoSimple = async (req, res) => {
    try {
        const { fecha_inicio, fecha_fin, productoid } = req.query;
        
        // Consulta más directa sin subconsultas complejas
        let query = `
            SELECT 
                p.productoid,
                p.titulo,
                COALESCE(c.nombrecategoria, 'Sin categoría') as categoria,
                COALESCE(SUM(dv.cantidad), 0) as unidades_vendidas,
                COALESCE(COUNT(DISTINCT v.ventaid), 0) as numero_ventas,
                COALESCE(p.precio, 0) as precio_promedio,
                COALESCE(SUM(dv.subtotal), 0) as total_ingresos,
                COALESCE(p.stock, 0) as stock_actual
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            LEFT JOIN detalleventa dv ON p.productoid = dv.productoid
            LEFT JOIN venta v ON dv.ventaid = v.ventaid
        `;
        
        const params = [];
        let conditions = [];
        
        if (fecha_inicio) {
            conditions.push(`v.fecha >= $${params.length + 1}`);
            params.push(fecha_inicio + ' 00:00:00');
        }
        
        if (fecha_fin) {
            conditions.push(`v.fecha <= $${params.length + 1}`);
            params.push(fecha_fin + ' 23:59:59');
        }
        
        if (productoid) {
            conditions.push(`p.productoid = $${params.length + 1}`);
            params.push(productoid);
        }
        
        // Solo agregar WHERE si hay condiciones
        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }
        
        query += ` GROUP BY p.productoid, p.titulo, c.nombrecategoria, p.precio, p.stock`;
        query += ` HAVING COALESCE(SUM(dv.cantidad), 0) > 0`;
        query += ` ORDER BY unidades_vendidas DESC, total_ingresos DESC`;
        
        const result = await pool.query(query, params);
        
        // Calcular resumen desde los resultados obtenidos
        const productos = result.rows;
        const resumen = {
            total_productos_vendidos: productos.length,
            total_unidades_vendidas: productos.reduce((sum, p) => sum + parseInt(p.unidades_vendidas || 0), 0),
            total_ingresos: productos.reduce((sum, p) => sum + parseFloat(p.total_ingresos || 0), 0),
            producto_mas_vendido: productos.length > 0 ? productos[0].titulo : 'N/A'
        };
        
        res.status(200).json({
            productos: productos,
            resumen: resumen
        });
        
    } catch (err) {
        console.error('Error en reporte simplificado:', err);
        res.status(500).json({ error: 'Error en el servidor', details: err.message });
    }
};

// Reporte de ventas por cliente
const reporteVentasCliente = async (req, res) => {
    try {
        const { fecha_inicio, fecha_fin, limite = 50, pais, min_compras } = req.query;
        
        let query = `
            SELECT 
                u.usuarioid,
                u.nombres || ' ' || u.apellidos as cliente,
                u.email,
                COALESCE(u.pais, 'No especificado') as pais,
                COALESCE(u.telefono, '') as telefono,
                COALESCE(u.dni, '') as dni,
                COUNT(v.ventaid) as total_compras,
                COALESCE(SUM(v.subtotal + COALESCE(v.envioprecio, 0)), 0) as total_gastado,
                COALESCE(AVG(v.subtotal + COALESCE(v.envioprecio, 0)), 0) as promedio_compra,
                MAX(v.fecha) as ultima_compra,
                MIN(v.fecha) as primera_compra,
                COALESCE(SUM(dv.cantidad), 0) as total_productos_comprados,
                COALESCE(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - MAX(v.fecha))) / 3600, 0) as horas_sin_comprar
            FROM usuario u
            INNER JOIN venta v ON u.usuarioid = v.usuarioid
            LEFT JOIN detalleventa dv ON v.ventaid = dv.ventaid
        `;
        
        const params = [];
        let conditions = [];
        
        if (fecha_inicio) {
            conditions.push(`v.fecha >= $${params.length + 1}`);
            params.push(fecha_inicio + ' 00:00:00');
        }
        
        if (fecha_fin) {
            conditions.push(`v.fecha <= $${params.length + 1}`);
            params.push(fecha_fin + ' 23:59:59');
        }
        
        if (pais) {
            conditions.push(`u.pais = $${params.length + 1}`);
            params.push(pais);
        }
        
        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }
        
        query += ` GROUP BY u.usuarioid, u.nombres, u.apellidos, u.email, u.pais, u.telefono, u.dni`;
        
        if (min_compras) {
            query += ` HAVING COUNT(v.ventaid) >= $${params.length + 1}`;
            params.push(min_compras);
        }
        
        query += ` ORDER BY total_gastado DESC LIMIT $${params.length + 1}`;
        params.push(limite);
        
        const result = await pool.query(query, params);
        
        // Procesar los resultados para convertir horas a días cuando sea necesario
        const clientesProcesados = result.rows.map(cliente => {
            const horasSinComprar = parseFloat(cliente.horas_sin_comprar || 0);
            return {
                ...cliente,
                horas_sin_comprar: horasSinComprar,
                dias_sin_comprar: Math.floor(horasSinComprar / 24)
            };
        });
        
        // Resumen calculado desde los resultados
        const resumen = {
            total_clientes: clientesProcesados.length,
            total_clientes_activos: clientesProcesados.length,
            total_facturado: clientesProcesados.reduce((sum, c) => sum + parseFloat(c.total_gastado || 0), 0),
            promedio_facturado_por_cliente: clientesProcesados.length > 0 ? 
                clientesProcesados.reduce((sum, c) => sum + parseFloat(c.total_gastado || 0), 0) / clientesProcesados.length : 0,
            cliente_top: clientesProcesados.length > 0 ? clientesProcesados[0].cliente : 'N/A'
        };
        
        res.status(200).json({
            clientes: clientesProcesados,
            resumen: resumen
        });
        
    } catch (err) {
        console.error('Error en reporte de clientes:', err);
        res.status(500).json({ error: 'Error en el servidor', details: err.message });
    }
};

// ======================== REPORTES DE INVENTARIO ========================

// Reporte de stock actual
const reporteStockActual = async (req, res) => {
    try {
        // Obtener parámetros tanto de query (GET) como de body (POST)
        const { categoria, estado_stock = 'todos', limite = 100 } = req.method === 'GET' ? req.query : req.body;
        
        let query = `
            SELECT 
                p.productoid,
                p.titulo,
                COALESCE(c.nombrecategoria, 'Sin categoría') as categoria,
                COALESCE(p.stock, 0) as stock,
                COALESCE(p.precio, 0) as precio,
                (COALESCE(p.stock, 0) * COALESCE(p.precio, 0)) as valor_inventario,
                CASE 
                    WHEN COALESCE(p.stock, 0) = 0 THEN 'Sin Stock'
                    WHEN COALESCE(p.stock, 0) <= 5 THEN 'Stock Bajo'
                    WHEN COALESCE(p.stock, 0) <= 20 THEN 'Stock Medio'
                    ELSE 'Stock Alto'
                END as estado_stock,
                COALESCE(p.nventas, 0) as nventas,
                COALESCE(i.total_proveedores, 0) as total_proveedores,
                COALESCE(i.cantidad_inventario, 0) as cantidad_inventario
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            LEFT JOIN (
                SELECT 
                    productoid, 
                    COUNT(DISTINCT proveedorid) as total_proveedores,
                    SUM(COALESCE(cantidad, 0)) as cantidad_inventario
                FROM inventario 
                WHERE proveedorid IS NOT NULL
                GROUP BY productoid
            ) i ON p.productoid = i.productoid
            WHERE 1=1
        `;
        
        const params = [];
        
        if (categoria) {
            query += ` AND c.categoriaid = $${params.length + 1}`;
            params.push(categoria);
        }
        
        if (estado_stock !== 'todos') {
            switch (estado_stock) {
                case 'sin_stock':
                    query += ` AND p.stock = 0`;
                    break;
                case 'stock_bajo':
                    query += ` AND p.stock > 0 AND p.stock <= 5`;
                    break;
                case 'stock_medio':
                    query += ` AND p.stock > 5 AND p.stock <= 20`;
                    break;
                case 'stock_alto':
                    query += ` AND p.stock > 20`;
                    break;
            }
        }
        
        query += ` ORDER BY p.stock ASC, p.titulo`;
        query += ` LIMIT $${params.length + 1}`;
        params.push(limite);
        
        const productos = await pool.query(query, params);
        
        // Resumen del inventario
        const resumenQuery = `
            SELECT 
                COUNT(*)::integer as total_productos,
                SUM(COALESCE(p.stock, 0))::integer as total_unidades,
                SUM(COALESCE(p.stock, 0) * COALESCE(p.precio, 0))::numeric as valor_total_inventario,
                SUM(CASE WHEN COALESCE(p.stock, 0) = 0 THEN 1 ELSE 0 END)::integer as productos_sin_stock,
                SUM(CASE WHEN COALESCE(p.stock, 0) <= 5 AND COALESCE(p.stock, 0) > 0 THEN 1 ELSE 0 END)::integer as productos_stock_bajo
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            ${categoria ? 'WHERE c.categoriaid = $1' : ''}
        `;
        
        const resumenParams = categoria ? [categoria] : [];
        const resumen = await pool.query(resumenQuery, resumenParams);
        
        // Análisis por estado de stock
        const estadosQuery = `
            SELECT 
                estado_stock,
                COUNT(*) as cantidad,
                ROUND((COUNT(*) * 100.0 / (SELECT COUNT(*) FROM producto)), 2) as porcentaje
            FROM (
                SELECT 
                    CASE 
                        WHEN COALESCE(p.stock, 0) = 0 THEN 'Sin Stock'
                        WHEN COALESCE(p.stock, 0) <= 5 THEN 'Stock Bajo'
                        WHEN COALESCE(p.stock, 0) <= 20 THEN 'Stock Medio'
                        ELSE 'Stock Alto'
                    END as estado_stock
                FROM producto p
                LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
                ${categoria ? 'WHERE c.categoriaid = $1' : ''}
            ) estados
            GROUP BY estado_stock
            ORDER BY cantidad DESC
        `;
        
        const estados = await pool.query(estadosQuery, resumenParams);
        
        // Productos críticos (sin stock o stock bajo)
        const criticosQuery = `
            SELECT 
                p.productoid,
                p.titulo,
                COALESCE(c.nombrecategoria, 'Sin categoría') as categoria,
                COALESCE(p.stock, 0) as stock,
                CASE 
                    WHEN COALESCE(p.stock, 0) = 0 THEN 'Sin Stock'
                    WHEN COALESCE(p.stock, 0) <= 5 THEN 'Stock Bajo'
                    ELSE 'Stock Normal'
                END as estado_stock
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            WHERE COALESCE(p.stock, 0) <= 5
            ${categoria ? 'AND c.categoriaid = $1' : ''}
            ORDER BY p.stock ASC, p.titulo
            LIMIT 20
        `;
        
        const criticos = await pool.query(criticosQuery, resumenParams);
        
        res.status(200).json({
            data: {
                productos: productos.rows,
                resumen: resumen.rows[0],
                productos_por_estado: estados.rows,
                productos_criticos: criticos.rows
            }
        });
        
    } catch (err) {
        console.error('Error en reporte de stock actual:', err);
        res.status(500).json({ error: 'Error en el servidor', details: err.message });
    }
};

// Reporte de movimientos de inventario
const reporteMovimientosInventario = async (req, res) => {
    try {
        const { fecha_inicio, fecha_fin, tipo_movimiento, productoid, limite = 100 } = req.query;
        
        // ======================== MOVIMIENTOS POR VENTAS (SALIDAS) ========================
        let ventasQuery = `
            SELECT 
                v.fecha,
                'Venta' as tipo_movimiento,
                p.titulo as producto,
                dv.cantidad,
                'Salida' as direccion,
                u.nombres || ' ' || u.apellidos as cliente,
                NULL as proveedor,
                v.nventa as referencia,
                p.productoid,
                (dv.subtotal / dv.cantidad) as precio_unitario,
                dv.subtotal as valor_total,
                v.estadoid,
                ev.nombre as estado_venta
            FROM venta v
            JOIN detalleventa dv ON v.ventaid = dv.ventaid
            JOIN producto p ON dv.productoid = p.productoid
            JOIN usuario u ON v.usuarioid = u.usuarioid
            JOIN estado_venta ev ON v.estadoid = ev.estadoid
            WHERE v.estadoid != (SELECT estadoid FROM estado_venta WHERE nombre = 'Cancelado' LIMIT 1)
        `;
        
        // ======================== MOVIMIENTOS POR CANCELACIONES (ENTRADAS) ========================
        let cancelacionesQuery = `
            SELECT 
                v.fecha,
                'Cancelacion' as tipo_movimiento,
                p.titulo as producto,
                dv.cantidad,
                'Entrada' as direccion,
                u.nombres || ' ' || u.apellidos as cliente,
                NULL as proveedor,
                'CANCELACION-' || v.nventa as referencia,
                p.productoid,
                (dv.subtotal / dv.cantidad) as precio_unitario,
                dv.subtotal as valor_total,
                v.estadoid,
                ev.nombre as estado_venta
            FROM venta v
            JOIN detalleventa dv ON v.ventaid = dv.ventaid
            JOIN producto p ON dv.productoid = p.productoid
            JOIN usuario u ON v.usuarioid = u.usuarioid
            JOIN estado_venta ev ON v.estadoid = ev.estadoid
            WHERE v.estadoid = (SELECT estadoid FROM estado_venta WHERE nombre = 'Cancelado' LIMIT 1)
        `;
        
        // ======================== MOVIMIENTOS POR ÓRDENES DE COMPRA (ENTRADAS) ========================
        let comprasQuery = `
            SELECT 
                COALESCE(doc.fecha_recepcion, oc.fecha_entrega_real, oc.fecha_orden) as fecha,
                'Compra' as tipo_movimiento,
                p.titulo as producto,
                doc.recibido as cantidad,
                'Entrada' as direccion,
                NULL as cliente,
                pr.nombre as proveedor,
                oc.numero_orden as referencia,
                p.productoid,
                doc.precio_unitario,
                (doc.recibido * doc.precio_unitario) as valor_total,
                NULL as estadoid,
                oc.estado as estado_venta
            FROM orden_compra oc
            JOIN detalle_orden_compra doc ON oc.ordencompraid = doc.ordencompraid
            JOIN producto p ON doc.productoid = p.productoid
            JOIN proveedor pr ON oc.proveedorid = pr.proveedorid
            WHERE doc.recibido > 0
        `;
        
        // ======================== MOVIMIENTOS POR AJUSTES DE INVENTARIO ========================
        // Detectar ajustes comparando cambios en la tabla inventario
        let ajustesQuery = `
            SELECT 
                i.fecha_modificacion as fecha,
                'Ajuste' as tipo_movimiento,
                p.titulo as producto,
                CASE 
                    WHEN i.cantidad > p.stock THEN (i.cantidad - p.stock)
                    ELSE (p.stock - i.cantidad)
                END as cantidad,
                CASE 
                    WHEN i.cantidad > p.stock THEN 'Entrada'
                    ELSE 'Salida'
                END as direccion,
                NULL as cliente,
                pr.nombre as proveedor,
                'AJUSTE-INV-' || i.inventarioid as referencia,
                p.productoid,
                p.precio as precio_unitario,
                (CASE 
                    WHEN i.cantidad > p.stock THEN (i.cantidad - p.stock)
                    ELSE (p.stock - i.cantidad)
                END * p.precio) as valor_total,
                NULL as estadoid,
                'Ajuste Manual' as estado_venta
            FROM inventario i
            JOIN producto p ON i.productoid = p.productoid
            LEFT JOIN proveedor pr ON i.proveedorid = pr.proveedorid
            WHERE i.fecha_modificacion IS NOT NULL
        `;

        const params = [];
        let whereClauseVentas = '';
        let whereClauseCancelaciones = '';
        let whereClauseCompras = '';
        let whereClauseAjustes = '';
        
        // ======================== APLICAR FILTROS ========================
        if (fecha_inicio) {
            whereClauseVentas += ` AND v.fecha >= $${params.length + 1}`;
            whereClauseCancelaciones += ` AND v.fecha >= $${params.length + 1}`;
            whereClauseCompras += ` AND COALESCE(doc.fecha_recepcion, oc.fecha_entrega_real, oc.fecha_orden) >= $${params.length + 1}`;
            whereClauseAjustes += ` AND i.fecha_modificacion >= $${params.length + 1}`;
            params.push(fecha_inicio + ' 00:00:00');
        }
        
        if (fecha_fin) {
            whereClauseVentas += ` AND v.fecha <= $${params.length + 1}`;
            whereClauseCancelaciones += ` AND v.fecha <= $${params.length + 1}`;
            whereClauseCompras += ` AND COALESCE(doc.fecha_recepcion, oc.fecha_entrega_real, oc.fecha_orden) <= $${params.length + 1}`;
            whereClauseAjustes += ` AND i.fecha_modificacion <= $${params.length + 1}`;
            params.push(fecha_fin + ' 23:59:59');
        }
        
        if (productoid) {
            whereClauseVentas += ` AND p.productoid = $${params.length + 1}`;
            whereClauseCancelaciones += ` AND p.productoid = $${params.length + 1}`;
            whereClauseCompras += ` AND p.productoid = $${params.length + 1}`;
            whereClauseAjustes += ` AND p.productoid = $${params.length + 1}`;
            params.push(productoid);
        }
        
        ventasQuery += whereClauseVentas;
        cancelacionesQuery += whereClauseCancelaciones;
        comprasQuery += whereClauseCompras;
        ajustesQuery += whereClauseAjustes;

        // ======================== CONSTRUIR QUERY UNION ========================
        let unionQuery = '';
        let hayMovimientos = false;
        
        if (!tipo_movimiento || tipo_movimiento === 'todos') {
            unionQuery = `(${ventasQuery}) UNION ALL (${cancelacionesQuery}) UNION ALL (${comprasQuery}) UNION ALL (${ajustesQuery})`;
            hayMovimientos = true;
        } else {
            switch (tipo_movimiento.toLowerCase()) {
                case 'venta':
                    unionQuery = ventasQuery;
                    hayMovimientos = true;
                    break;
                case 'cancelacion':
                    unionQuery = cancelacionesQuery;
                    hayMovimientos = true;
                    break;
                case 'compra':
                    unionQuery = comprasQuery;
                    hayMovimientos = true;
                    break;
                case 'ajuste':
                    unionQuery = ajustesQuery;
                    hayMovimientos = true;
                    break;
                default:
                    unionQuery = `(${ventasQuery}) UNION ALL (${cancelacionesQuery}) UNION ALL (${comprasQuery}) UNION ALL (${ajustesQuery})`;
                    hayMovimientos = true;
            }
        }
        
        if (!hayMovimientos) {
            return res.status(200).json({
                movimientos: [],
                resumen: {
                    total_movimientos: 0,
                    total_entradas: 0,
                    total_salidas: 0,
                    productos_afectados: 0,
                    valor_total_movimientos: 0
                },
                mensaje: 'No se encontraron movimientos para el filtro seleccionado'
            });
        }

        unionQuery += ` ORDER BY fecha DESC LIMIT $${params.length + 1}`;
        params.push(limite);
        
        const result = await pool.query(unionQuery, params);
        
        // ======================== CALCULAR RESUMEN ========================
        const movimientos = result.rows;
        const resumen = {
            total_movimientos: movimientos.length,
            total_entradas: movimientos.filter(m => m.direccion === 'Entrada').length,
            total_salidas: movimientos.filter(m => m.direccion === 'Salida').length,
            productos_afectados: [...new Set(movimientos.map(m => m.productoid))].length,
            valor_total_movimientos: movimientos.reduce((sum, m) => sum + parseFloat(m.valor_total || 0), 0)
        };
        
        res.status(200).json({
            movimientos: movimientos,
            resumen: resumen,
            mensaje: movimientos.length === 0 ? 
                'No se encontraron movimientos en el período seleccionado.' : 
                `Se encontraron ${movimientos.length} movimientos de inventario.`
        });
        
    } catch (err) {
        console.error('❌ Error en reporte de movimientos de inventario:', err);
        res.status(500).json({ 
            error: 'Error en el servidor', 
            details: err.message 
        });
    }
};

// ======================== REPORTES FINANCIEROS ========================

// Reporte de cuentas por cobrar
const reporteEstadoPagos = async (req, res) => {
    try {
        const { fecha_corte } = req.query;
        const fechaCorte = fecha_corte || new Date().toISOString().split('T')[0];
        
        const query = `
            SELECT 
                v.ventaid,
                v.nventa,
                v.fecha,
                u.nombres || ' ' || u.apellidos as cliente,
                u.email,
                u.telefono,
                u.pais,
                (v.subtotal + COALESCE(v.envioprecio, 0)) as total_venta,
                CASE 
                    WHEN v.transaccion IS NOT NULL AND v.transaccion != '' 
                    THEN (v.subtotal + COALESCE(v.envioprecio, 0))
                    ELSE 0
                END as pagado,
                CASE 
                    WHEN v.transaccion IS NULL OR v.transaccion = '' 
                    THEN (v.subtotal + COALESCE(v.envioprecio, 0))
                    ELSE 0
                END as saldo_pendiente,
                EXTRACT(DAYS FROM CURRENT_DATE - v.fecha) as dias_transcurridos,
                CASE 
                    WHEN v.estadoid = 4 THEN 'Completado'
                    WHEN v.estadoid = 5 THEN 'Cancelado'
                    WHEN v.estadoid = 3 THEN 'En Envío'
                    WHEN v.estadoid = 2 THEN 'En Preparación'
                    ELSE 'Procesando'
                END as rango_estado,
                ev.nombre as estado_venta,
                CASE 
                    WHEN v.transaccion IS NOT NULL AND v.transaccion != '' 
                    THEN 'PayPal (' || v.transaccion || ')'
                    ELSE 'Pago Fallido'
                END as metodo_pago,
                CASE 
                    WHEN v.transaccion IS NOT NULL AND v.transaccion != '' 
                    THEN 'Pagado'
                    ELSE 'Error de Pago'
                END as estado_pago
            FROM venta v
            JOIN usuario u ON v.usuarioid = u.usuarioid
            JOIN estado_venta ev ON v.estadoid = ev.estadoid
            WHERE v.fecha <= $1
            AND (v.subtotal + COALESCE(v.envioprecio, 0)) > 0
            ORDER BY v.fecha DESC
        `;
        
        const result = await pool.query(query, [fechaCorte]);
        
        // Resumen actualizado para estado de pagos
        const resumenQuery = `
            SELECT 
                COUNT(*) as total_transacciones,
                COUNT(CASE WHEN v.transaccion IS NOT NULL AND v.transaccion != '' THEN 1 END) as pagos_exitosos,
                COUNT(CASE WHEN v.transaccion IS NULL OR v.transaccion = '' THEN 1 END) as pagos_fallidos,
                COUNT(CASE WHEN v.estadoid = 4 THEN 1 END) as entregas_completadas,
                COUNT(CASE WHEN v.estadoid = 5 THEN 1 END) as ventas_canceladas,
                COUNT(CASE WHEN v.estadoid IN (1,2,3) THEN 1 END) as en_proceso,
                SUM(CASE WHEN v.transaccion IS NOT NULL AND v.transaccion != '' 
                    THEN (v.subtotal + COALESCE(v.envioprecio, 0)) ELSE 0 END) as total_cobrado,
                SUM(CASE WHEN v.transaccion IS NULL OR v.transaccion = '' 
                    THEN (v.subtotal + COALESCE(v.envioprecio, 0)) ELSE 0 END) as total_perdido,
                COUNT(DISTINCT v.usuarioid) as clientes_afectados
            FROM venta v
            JOIN estado_venta ev ON v.estadoid = ev.estadoid
            WHERE v.fecha <= $1
        `;
        
        const resumen = await pool.query(resumenQuery, [fechaCorte]);
        
        res.status(200).json({
            transacciones: result.rows,
            resumen: resumen.rows[0],
            tipo_reporte: 'estado_pagos',
            mensaje: result.rows.length === 0 ? 
                'No hay transacciones en el período seleccionado.' : 
                `Se encontraron ${result.rows.length} transacciones.`
        });
        
    } catch (err) {
        console.error('Error en reporte de estado de pagos:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Reporte de cuentas por pagar
const reporteCuentasPorPagar = async (req, res) => {
    try {
        const { fecha_corte } = req.query;
        const fechaCorte = fecha_corte || new Date().toISOString().split('T')[0];
        
        const query = `
            SELECT 
                oc.ordencompraid,
                oc.numero_orden,
                oc.fecha_orden,
                pr.nombre as proveedor,
                pr.email,
                pr.telefono,
                oc.total as total_orden,
                
                -- Calcular pagado desde flujo_caja
                COALESCE(
                    (SELECT SUM(fc.monto) 
                     FROM flujo_caja fc 
                     WHERE fc.referencia_documento = oc.numero_orden 
                     AND fc.tipo = 'Egreso' 
                     AND fc.categoria = 'Compras'
                     AND fc.estado = 'Confirmado'), 
                    0
                ) as pagado,
                
                -- Saldo pendiente = total - pagado
                oc.total - COALESCE(
                    (SELECT SUM(fc.monto) 
                     FROM flujo_caja fc 
                     WHERE fc.referencia_documento = oc.numero_orden 
                     AND fc.tipo = 'Egreso' 
                     AND fc.categoria = 'Compras'
                     AND fc.estado = 'Confirmado'), 
                    0
                ) as saldo_pendiente,
                
                oc.fecha_entrega_esperada,
                EXTRACT(DAYS FROM CURRENT_DATE - oc.fecha_orden) as dias_desde_orden,
                CASE 
                    WHEN EXTRACT(DAYS FROM CURRENT_DATE - oc.fecha_orden) <= 30 THEN '0-30 días'
                    WHEN EXTRACT(DAYS FROM CURRENT_DATE - oc.fecha_orden) <= 60 THEN '31-60 días'
                    WHEN EXTRACT(DAYS FROM CURRENT_DATE - oc.fecha_orden) <= 90 THEN '61-90 días'
                    ELSE 'Más de 90 días'
                END as rango_antiguedad,
                oc.estado
            FROM orden_compra oc
            JOIN proveedor pr ON oc.proveedorid = pr.proveedorid
            WHERE oc.fecha_orden <= $1
            AND oc.estado NOT IN ('Cancelada', 'Devuelta')
            -- Solo mostrar órdenes con saldo pendiente
            AND oc.total > COALESCE(
                (SELECT SUM(fc.monto) 
                 FROM flujo_caja fc 
                 WHERE fc.referencia_documento = oc.numero_orden 
                 AND fc.tipo = 'Egreso' 
                 AND fc.categoria = 'Compras'
                 AND fc.estado = 'Confirmado'), 
                0
            )
            ORDER BY oc.fecha_orden DESC
        `;
        
        const result = await pool.query(query, [fechaCorte]);
        
        // Resumen actualizado
        const resumenQuery = `
            WITH pagos_por_orden AS (
                SELECT 
                    oc.ordencompraid,
                    oc.total,
                    oc.fecha_orden,
                    COALESCE(
                        (SELECT SUM(fc.monto) 
                         FROM flujo_caja fc 
                         WHERE fc.referencia_documento = oc.numero_orden 
                         AND fc.tipo = 'Egreso' 
                         AND fc.categoria = 'Compras'
                         AND fc.estado = 'Confirmado'), 
                        0
                    ) as pagado
                FROM orden_compra oc
                WHERE oc.fecha_orden <= $1
                AND oc.estado NOT IN ('Cancelada', 'Devuelta')
            )
            SELECT 
                COUNT(*)::integer as total_ordenes,
                COALESCE(SUM(total - pagado), 0)::numeric as total_por_pagar,
                COALESCE(SUM(CASE WHEN EXTRACT(DAYS FROM CURRENT_DATE - fecha_orden) <= 30 
                    AND total > pagado THEN total - pagado ELSE 0 END), 0)::numeric as antiguedad_0_30,
                COALESCE(SUM(CASE WHEN EXTRACT(DAYS FROM CURRENT_DATE - fecha_orden) BETWEEN 31 AND 60 
                    AND total > pagado THEN total - pagado ELSE 0 END), 0)::numeric as antiguedad_31_60,
                COALESCE(SUM(CASE WHEN EXTRACT(DAYS FROM CURRENT_DATE - fecha_orden) BETWEEN 61 AND 90 
                    AND total > pagado THEN total - pagado ELSE 0 END), 0)::numeric as antiguedad_61_90,
                COALESCE(SUM(CASE WHEN EXTRACT(DAYS FROM CURRENT_DATE - fecha_orden) > 90 
                    AND total > pagado THEN total - pagado ELSE 0 END), 0)::numeric as antiguedad_mas_90
            FROM pagos_por_orden
            WHERE total > pagado
        `;
        
        const resumen = await pool.query(resumenQuery, [fechaCorte]);
        
        res.status(200).json({
            ordenes: result.rows,
            resumen: resumen.rows[0],
            mensaje: result.rows.length === 0 ? 
                'No hay órdenes pendientes de pago en el período seleccionado.' : 
                `Se encontraron ${result.rows.length} órdenes pendientes de pago.`
        });
        
    } catch (err) {
        console.error('Error en reporte de cuentas por pagar:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// ======================== REPORTES ADMINISTRATIVOS ========================

// Reporte de actividad de usuarios
const reporteActividadUsuarios = async (req, res) => {
    try {
        const { 
            fecha_inicio, 
            fecha_fin, 
            tipo_usuario = 'todos',
            departamento,
            limite = 100 
        } = req.query;
        
        // Query principal para actividad de usuarios
        let query = `
            SELECT 
                u.usuarioid,
                u.nombres || ' ' || u.apellidos as usuario,
                u.email,
                u.tipo_usuario,
                u.estado as estado_usuario,
                u.fecha_creacion as fecha_registro,
                u.fecha_actualizacion as ultima_actualizacion,
                
                -- Información de empleado si aplica
                e.codigo_empleado,
                d.nombre as departamento,
                c.nombre as cargo,
                e.estado_empleado,
                
                -- Roles del usuario
                STRING_AGG(DISTINCT r.nombre, ', ') as roles,
                
                -- Actividad en ventas (como cliente o como procesador)
                COUNT(DISTINCT v1.ventaid) as ventas_como_cliente,
                COUNT(DISTINCT v2.ventaid) as ventas_procesadas,
                
                -- Actividad en órdenes de compra
                COUNT(DISTINCT oc.ordencompraid) as ordenes_compra_creadas,
                
                -- Actividad en flujo de caja
                COUNT(DISTINCT fc.flujoid) as movimientos_financieros,
                
                -- Actividad en asientos contables
                COUNT(DISTINCT ac.asientoid) as asientos_contables,
                
                -- Logs de actividad como empleado
                COUNT(DISTINCT log1.logid) as actividades_como_empleado,
                COUNT(DISTINCT log2.logid) as actividades_registradas,
                
                -- Última actividad
                GREATEST(
                    COALESCE(MAX(v1.fecha), '1900-01-01'::timestamp),
                    COALESCE(MAX(v2.fecha), '1900-01-01'::timestamp),
                    COALESCE(MAX(oc.fecha_orden), '1900-01-01'::timestamp),
                    COALESCE(MAX(fc.fecha_creacion), '1900-01-01'::timestamp),
                    COALESCE(MAX(ac.fecha_creacion), '1900-01-01'::timestamp),
                    COALESCE(MAX(log1.fecha_actividad), '1900-01-01'::timestamp),
                    COALESCE(MAX(log2.fecha_actividad), '1900-01-01'::timestamp)
                ) as ultima_actividad,
                
                -- Días sin actividad
                EXTRACT(DAYS FROM CURRENT_TIMESTAMP - GREATEST(
                    COALESCE(MAX(v1.fecha), '1900-01-01'::timestamp),
                    COALESCE(MAX(v2.fecha), '1900-01-01'::timestamp),
                    COALESCE(MAX(oc.fecha_orden), '1900-01-01'::timestamp),
                    COALESCE(MAX(fc.fecha_creacion), '1900-01-01'::timestamp),
                    COALESCE(MAX(ac.fecha_creacion), '1900-01-01'::timestamp),
                    COALESCE(MAX(log1.fecha_actividad), '1900-01-01'::timestamp),
                    COALESCE(MAX(log2.fecha_actividad), '1900-01-01'::timestamp)
                )) as dias_sin_actividad
                
            FROM usuario u
            LEFT JOIN empleado e ON u.usuarioid = e.usuarioid
            LEFT JOIN departamento d ON e.departamentoid = d.departamentoid
            LEFT JOIN cargo c ON e.cargoid = c.cargoid
            LEFT JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            LEFT JOIN rol r ON ru.rolid = r.rolid
            
            -- Ventas como cliente
            LEFT JOIN venta v1 ON u.usuarioid = v1.usuarioid
            
            -- Ventas procesadas (en detalleventa hay referencia al usuario que procesó)
            LEFT JOIN detalleventa dv ON u.usuarioid = dv.usuarioid
            LEFT JOIN venta v2 ON dv.ventaid = v2.ventaid
            
            -- Órdenes de compra creadas
            LEFT JOIN orden_compra oc ON u.usuarioid = oc.usuarioid
            
            -- Movimientos de flujo de caja
            LEFT JOIN flujo_caja fc ON u.usuarioid = fc.usuarioid
            
            -- Asientos contables
            LEFT JOIN asiento_contable ac ON u.usuarioid = ac.usuarioid
            
            -- Logs como empleado (actividades realizadas por el empleado)
            LEFT JOIN log_actividad_empleado log1 ON e.empleadoid = log1.empleadoid
            
            -- Logs como usuario registrador (actividades que registró sobre otros)
            LEFT JOIN log_actividad_empleado log2 ON u.usuarioid = log2.usuarioid
            
            WHERE 1=1
        `;
        
        const params = [];
        
        // Filtros de fecha
        if (fecha_inicio) {
            query += ` AND (
                v1.fecha >= $${params.length + 1} OR 
                v2.fecha >= $${params.length + 1} OR 
                oc.fecha_orden >= $${params.length + 1} OR 
                fc.fecha_creacion >= $${params.length + 1} OR 
                ac.fecha_creacion >= $${params.length + 1} OR 
                log1.fecha_actividad >= $${params.length + 1} OR 
                log2.fecha_actividad >= $${params.length + 1}
            )`;
            params.push(fecha_inicio + ' 00:00:00');
        }
        
        if (fecha_fin) {
            query += ` AND (
                v1.fecha <= $${params.length + 1} OR 
                v2.fecha <= $${params.length + 1} OR 
                oc.fecha_orden <= $${params.length + 1} OR 
                fc.fecha_creacion <= $${params.length + 1} OR 
                ac.fecha_creacion <= $${params.length + 1} OR 
                log1.fecha_actividad <= $${params.length + 1} OR 
                log2.fecha_actividad <= $${params.length + 1}
            )`;
            params.push(fecha_fin + ' 23:59:59');
        }
        
        // Filtro por tipo de usuario
        if (tipo_usuario !== 'todos') {
            query += ` AND u.tipo_usuario = $${params.length + 1}`;
            params.push(tipo_usuario);
        }
        
        // Filtro por departamento
        if (departamento) {
            query += ` AND d.departamentoid = $${params.length + 1}`;
            params.push(departamento);
        }
        
        query += ` GROUP BY 
            u.usuarioid, u.nombres, u.apellidos, u.email, u.tipo_usuario, 
            u.estado, u.fecha_creacion, u.fecha_actualizacion,
            e.codigo_empleado, d.nombre, c.nombre, e.estado_empleado
        `;
        
        query += ` ORDER BY ultima_actividad DESC NULLS LAST`;
        query += ` LIMIT $${params.length + 1}`;
        params.push(limite);
        
        const result = await pool.query(query, params);
        
        // Calcular resumen
        const usuarios = result.rows;
        const resumen = {
            total_usuarios: usuarios.length,
            usuarios_activos: usuarios.filter(u => u.estado_usuario === 'Activo').length,
            usuarios_inactivos: usuarios.filter(u => u.estado_usuario === 'Inactivo').length,
            empleados: usuarios.filter(u => u.tipo_usuario === 'Empleado').length,
            administradores: usuarios.filter(u => u.tipo_usuario === 'Administrador').length,
            clientes: usuarios.filter(u => u.tipo_usuario === 'Cliente').length,
            con_actividad_reciente: usuarios.filter(u => u.dias_sin_actividad <= 30).length,
            sin_actividad_30_dias: usuarios.filter(u => u.dias_sin_actividad > 30).length,
            total_ventas_procesadas: usuarios.reduce((sum, u) => sum + parseInt(u.ventas_procesadas || 0), 0),
            total_ordenes_creadas: usuarios.reduce((sum, u) => sum + parseInt(u.ordenes_compra_creadas || 0), 0),
            total_movimientos_financieros: usuarios.reduce((sum, u) => sum + parseInt(u.movimientos_financieros || 0), 0)
        };
        
        res.status(200).json({
            usuarios: usuarios,
            resumen: resumen,
            mensaje: usuarios.length === 0 ? 
                'No hay actividad de usuarios en el período seleccionado.' : 
                `Se encontraron ${usuarios.length} usuarios con actividad.`
        });
        
    } catch (err) {
        console.error('Error en reporte de actividad de usuarios:', err);
        res.status(500).json({ error: 'Error en el servidor', details: err.message });
    }
};

// Dashboard de reportes (resumen general)
const dashboardReportes = async (req, res) => {
    try {
        const { periodo = '30' } = req.query; // días
        const fechaInicio = new Date();
        fechaInicio.setDate(fechaInicio.getDate() - parseInt(periodo));
        const fechaInicioStr = fechaInicio.toISOString().split('T')[0] + ' 00:00:00';
        
        // Resumen de ventas
        const ventasQuery = `
            SELECT 
                COUNT(*) as total_ventas,
                COALESCE(SUM(subtotal + COALESCE(envioprecio, 0)), 0) as total_facturado,
                COALESCE(AVG(subtotal + COALESCE(envioprecio, 0)), 0) as promedio_venta
            FROM venta 
            WHERE fecha >= $1
        `;
        
        // Resumen de productos
        const productosQuery = `
            SELECT 
                COUNT(*) as total_productos,
                SUM(COALESCE(stock, 0)) as total_stock,
                SUM(CASE WHEN COALESCE(stock, 0) <= 5 THEN 1 ELSE 0 END) as productos_stock_bajo,
                SUM(COALESCE(stock, 0) * COALESCE(precio, 0)) as valor_inventario
            FROM producto
        `;
        
        // Resumen de clientes
        const clientesQuery = `
            SELECT 
                COUNT(DISTINCT u.usuarioid) as total_clientes,
                COUNT(DISTINCT v.usuarioid) as clientes_activos
            FROM usuario u
            LEFT JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            LEFT JOIN rol r ON ru.rolid = r.rolid
            LEFT JOIN venta v ON u.usuarioid = v.usuarioid AND v.fecha >= $1
            WHERE (r.nombre = 'Cliente' OR r.nombre IS NULL)
        `;
        
        // Resumen de órdenes de compra
        const ordenesQuery = `
            SELECT 
                COUNT(*) as total_ordenes,
                COALESCE(SUM(total), 0) as total_ordenes_valor,
                SUM(CASE WHEN estado = 'Pendiente' THEN 1 ELSE 0 END) as ordenes_pendientes
            FROM orden_compra 
            WHERE fecha_orden >= $1
        `;
        
        const [ventas, productos, clientes, ordenes] = await Promise.all([
            pool.query(ventasQuery, [fechaInicioStr]),
            pool.query(productosQuery),
            pool.query(clientesQuery, [fechaInicioStr]),
            pool.query(ordenesQuery, [fechaInicioStr])
        ]);
        
        res.status(200).json({
            periodo_dias: parseInt(periodo),
            ventas: ventas.rows[0],
            productos: productos.rows[0],
            clientes: clientes.rows[0],
            ordenes: ordenes.rows[0]
        });
        
    } catch (err) {
        console.error('Error en dashboard de reportes:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Método adicional para obtener categorías para los filtros
const obtenerCategorias = async (req, res) => {
    try {
        const query = `
            SELECT 
                c.categoriaid,
                c.nombrecategoria,
                COUNT(p.productoid) as total_productos
            FROM categoria c
            LEFT JOIN producto p ON c.categoriaid = p.categoriaid
            GROUP BY c.categoriaid, c.nombrecategoria
            ORDER BY c.nombrecategoria
        `;
        
        const result = await pool.query(query);
        
        res.status(200).json({
            data: result.rows
        });
        
    } catch (err) {
        console.error('Error al obtener categorías:', err);
        res.status(500).json({ error: 'Error en el servidor', details: err.message });
    }
};

const obtenerProductos = async (req, res) => {
    try {
        const query = `
            SELECT 
                p.productoid,
                p.titulo,
                COALESCE(c.nombrecategoria, 'Sin categoría') as categoria,
                p.stock
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            ORDER BY p.titulo
        `;
        
        const result = await pool.query(query);
        
        res.status(200).json(result.rows);
        
    } catch (err) {
        console.error('Error al obtener productos:', err);
        res.status(500).json({ error: 'Error en el servidor', details: err.message });
    }
};



module.exports = {
    // Reportes de ventas
    reporteVentasPeriodo,
    reporteVentasProductoSimple,
    reporteVentasCliente,
    
    // Reportes de inventario
    reporteStockActual,
    reporteMovimientosInventario,
    
    // Reportes financieros
    reporteEstadoPagos,
    reporteCuentasPorPagar,
    
    // Reportes administrativos
    reporteActividadUsuarios,
    
    // Dashboard
    dashboardReportes,

    // Utilitarios
    obtenerCategorias,
    obtenerProductos
};