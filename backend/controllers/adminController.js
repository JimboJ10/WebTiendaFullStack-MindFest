const pool = require('../db/pool');
const kpi_ganancias_mensuales_admin = async (req, res) => {
    try {
        // Obtener el año de la consulta (si no se proporciona, usar el año actual)
        const year = req.query.year || new Date().getFullYear();

        const result = await pool.query(`
            SELECT 
                DATE_TRUNC('month', fecha) AS mes,
                EXTRACT(YEAR FROM fecha) AS anio,
                SUM(subtotal) AS total_mes,
                COUNT(ventaid) AS num_ventas
            FROM venta 
            WHERE EXTRACT(YEAR FROM fecha) = $1
            GROUP BY mes, anio
            ORDER BY mes;
        `, [year]);

        // Crear objeto con los meses del año específico
        const allMonths = Array.from({ length: 12 }, (_, i) => ({
            mes: new Date(year, i, 1),
            total_mes: 0,
            num_ventas: 0,
            anio: parseInt(year)
        }));

        // Combinar resultados
        const monthlyData = allMonths.map(month => {
            const found = result.rows.find(row => 
                new Date(row.mes).getMonth() === month.mes.getMonth()
            );
            return found ? found : month;
        });

        const kpis = {
            year: parseInt(year),
            total_ganancia: result.rows.reduce((sum, row) => sum + parseFloat(row.total_mes), 0),
            total_mes: result.rows.length > 0 ? parseFloat(result.rows[result.rows.length - 1].total_mes) : 0,
            total_mes_anterior: result.rows.length > 1 ? parseFloat(result.rows[result.rows.length - 2].total_mes) : 0,
            count_ventas: result.rows.reduce((sum, row) => sum + parseInt(row.num_ventas, 10), 0),
            monthlyData: monthlyData
        };

        res.json(kpis);
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Obtener métricas generales
const obtener_metricas_generales = async (req, res) => {
    try {
        // Total de ventas
        const ventasResult = await pool.query(`
            SELECT 
                COUNT(*) as total_ventas,
                COALESCE(SUM(subtotal + envioprecio), 0) as monto_total_ventas,
                AVG(subtotal + envioprecio) as promedio_venta
            FROM venta 
            WHERE fecha >= CURRENT_DATE - INTERVAL '30 days'
        `);

        // Total de productos
        const productosResult = await pool.query(`
            SELECT 
                COUNT(*) as total_productos,
                COUNT(CASE WHEN stock > 0 THEN 1 END) as productos_con_stock,
                COUNT(CASE WHEN stock <= 5 THEN 1 END) as productos_stock_bajo
            FROM producto
        `);

        // Total de usuarios registrados
        const usuariosResult = await pool.query(`
            SELECT 
                COUNT(*) as total_usuarios,
                COUNT(CASE WHEN fecha_creacion >= CURRENT_DATE - INTERVAL '30 days' THEN 1 END) as nuevos_usuarios_mes
            FROM usuario 
            WHERE tipo_usuario = 'Cliente'
        `);

        // Productos más vendidos
        const topProductosResult = await pool.query(`
            SELECT p.titulo, p.nventas, p.precio
            FROM producto p
            ORDER BY p.nventas DESC
            LIMIT 5
        `);

        res.status(200).json({
            ventas: ventasResult.rows[0],
            productos: productosResult.rows[0],
            usuarios: usuariosResult.rows[0],
            top_productos: topProductosResult.rows
        });

    } catch (error) {
        console.error('Error al obtener métricas generales:');
        res.status(500).json({ message: 'Error interno del servidor' });
    }
};

// Obtener datos para gráfico de ventas por período
const obtener_grafico_ventas = async (req, res) => {
    const { periodo } = req.params; // 'dia', 'semana', 'mes', 'año'
    
    try {
        let query = '';
        
        switch (periodo) {
            case 'dia':
                query = `
                    SELECT 
                        TO_CHAR(fecha, 'YYYY-MM-DD') as fecha,
                        COUNT(*) as cantidad_ventas,
                        COALESCE(SUM(subtotal + envioprecio), 0) as total_ventas
                    FROM venta 
                    WHERE fecha >= CURRENT_DATE - INTERVAL '7 days'
                    GROUP BY TO_CHAR(fecha, 'YYYY-MM-DD')
                    ORDER BY fecha
                `;
                break;
            case 'semana':
                query = `
                    SELECT 
                        TO_CHAR(fecha, 'YYYY-"W"WW') as fecha,
                        COUNT(*) as cantidad_ventas,
                        COALESCE(SUM(subtotal + envioprecio), 0) as total_ventas
                    FROM venta 
                    WHERE fecha >= CURRENT_DATE - INTERVAL '8 weeks'
                    GROUP BY TO_CHAR(fecha, 'YYYY-"W"WW')
                    ORDER BY fecha
                `;
                break;
            case 'mes':
                query = `
                    SELECT 
                        TO_CHAR(fecha, 'YYYY-MM') as fecha,
                        COUNT(*) as cantidad_ventas,
                        COALESCE(SUM(subtotal + envioprecio), 0) as total_ventas
                    FROM venta 
                    WHERE fecha >= CURRENT_DATE - INTERVAL '12 months'
                    GROUP BY TO_CHAR(fecha, 'YYYY-MM')
                    ORDER BY fecha
                `;
                break;
            case 'año':
                query = `
                    SELECT 
                        TO_CHAR(fecha, 'YYYY') as fecha,
                        COUNT(*) as cantidad_ventas,
                        COALESCE(SUM(subtotal + envioprecio), 0) as total_ventas
                    FROM venta 
                    GROUP BY TO_CHAR(fecha, 'YYYY')
                    ORDER BY fecha
                `;
                break;
            default:
                query = `
                    SELECT 
                        TO_CHAR(fecha, 'YYYY-MM') as fecha,
                        COUNT(*) as cantidad_ventas,
                        COALESCE(SUM(subtotal + envioprecio), 0) as total_ventas
                    FROM venta 
                    WHERE fecha >= CURRENT_DATE - INTERVAL '6 months'
                    GROUP BY TO_CHAR(fecha, 'YYYY-MM')
                    ORDER BY fecha
                `;
        }

        const result = await pool.query(query);
        res.status(200).json(result.rows);

    } catch (error) {
        console.error('Error al obtener gráfico de ventas:');
        res.status(500).json({ message: 'Error interno del servidor' });
    }
};

// Obtener productos más vendidos
const obtener_productos_mas_vendidos = async (req, res) => {
    const { limite } = req.params;
    
    try {
        const query = `
            SELECT 
                p.productoid,
                p.titulo,
                p.precio,
                p.nventas,
                p.stock,
                c.nombrecategoria,
                p.portada
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            WHERE p.nventas > 0
            ORDER BY p.nventas DESC
            LIMIT $1
        `;

        const result = await pool.query(query, [limite || 10]);
        res.status(200).json(result.rows);

    } catch (error) {
        console.error('Error al obtener productos más vendidos:');
        res.status(500).json({ message: 'Error interno del servidor' });
    }
};

// Obtener categorías más vendidas
const obtener_categorias_mas_vendidas = async (req, res) => {
    try {
        const query = `
            SELECT 
                c.categoriaid,
                c.nombrecategoria,
                COUNT(dv.detalleventaid) as total_ventas,
                SUM(dv.cantidad) as cantidad_vendida,
                SUM(dv.subtotal) as ingresos_categoria
            FROM categoria c
            LEFT JOIN producto p ON c.categoriaid = p.categoriaid
            LEFT JOIN detalleventa dv ON p.productoid = dv.productoid
            LEFT JOIN venta v ON dv.ventaid = v.ventaid
            WHERE v.fecha >= CURRENT_DATE - INTERVAL '30 days'
            GROUP BY c.categoriaid, c.nombrecategoria
            HAVING COUNT(dv.detalleventaid) > 0
            ORDER BY total_ventas DESC
            LIMIT 10
        `;

        const result = await pool.query(query);
        res.status(200).json(result.rows);

    } catch (error) {
        console.error('Error al obtener categorías más vendidas:');
        res.status(500).json({ message: 'Error interno del servidor' });
    }
};

// Obtener actividad reciente
const obtener_actividad_reciente = async (req, res) => {
    const { limite } = req.params;
    
    try {
        const query = `
            SELECT 
                'venta' as tipo,
                v.ventaid as id,
                CONCAT('Nueva venta #', v.nventa, ' por $', v.subtotal + v.envioprecio) as descripcion,
                v.fecha as fecha_actividad,
                u.nombres || ' ' || u.apellidos as usuario_info
            FROM venta v
            LEFT JOIN usuario u ON v.usuarioid = u.usuarioid
            WHERE v.fecha >= CURRENT_DATE - INTERVAL '7 days'
            
            UNION ALL
            
            SELECT 
                'usuario' as tipo,
                u.usuarioid as id,
                CONCAT('Nuevo usuario registrado: ', u.nombres, ' ', u.apellidos) as descripcion,
                u.fecha_creacion as fecha_actividad,
                u.email as usuario_info
            FROM usuario u
            WHERE u.fecha_creacion >= CURRENT_DATE - INTERVAL '7 days'
            AND u.tipo_usuario = 'Cliente'
            
            ORDER BY fecha_actividad DESC
            LIMIT $1
        `;

        const result = await pool.query(query, [limite || 20]);
        res.status(200).json(result.rows);

    } catch (error) {
        console.error('Error al obtener actividad reciente:');
        res.status(500).json({ message: 'Error interno del servidor' });
    }
};

// Obtener productos con stock bajo
const obtener_productos_stock_bajo = async (req, res) => {
    try {
        const query = `
            SELECT 
                p.productoid,
                p.titulo,
                p.stock,
                p.precio,
                c.nombrecategoria,
                p.portada
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            WHERE p.stock <= 5 AND p.stock >= 0
            ORDER BY p.stock ASC, p.nventas DESC
        `;

        const result = await pool.query(query);
        res.status(200).json(result.rows);

    } catch (error) {
        console.error('Error al obtener productos con stock bajo:');
        res.status(500).json({ message: 'Error interno del servidor' });
    }
};

// Obtener resumen de ventas de hoy
const obtener_resumen_ventas_hoy = async (req, res) => {
    try {
        const query = `
            SELECT 
                COUNT(*) as ventas_hoy,
                COALESCE(SUM(subtotal + envioprecio), 0) as ingresos_hoy,
                AVG(subtotal + envioprecio) as promedio_venta_hoy,
                COUNT(DISTINCT usuarioid) as clientes_compraron_hoy
            FROM venta 
            WHERE DATE(fecha) = CURRENT_DATE
        `;

        const ventasHoy = await pool.query(query);

        // Comparar con ayer
        const queryAyer = `
            SELECT 
                COUNT(*) as ventas_ayer,
                COALESCE(SUM(subtotal + envioprecio), 0) as ingresos_ayer
            FROM venta 
            WHERE DATE(fecha) = CURRENT_DATE - INTERVAL '1 day'
        `;

        const ventasAyer = await pool.query(queryAyer);

        const resultado = {
            hoy: ventasHoy.rows[0],
            ayer: ventasAyer.rows[0]
        };

        res.status(200).json(resultado);

    } catch (error) {
        console.error('Error al obtener resumen de ventas de hoy:');
        res.status(500).json({ message: 'Error interno del servidor' });
    }
};

module.exports = {
    kpi_ganancias_mensuales_admin,
    obtener_metricas_generales,
    obtener_grafico_ventas,
    obtener_productos_mas_vendidos,
    obtener_categorias_mas_vendidas,
    obtener_actividad_reciente,
    obtener_productos_stock_bajo,
    obtener_resumen_ventas_hoy
};
