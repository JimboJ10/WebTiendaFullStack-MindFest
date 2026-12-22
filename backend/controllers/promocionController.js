const pool = require('../db/pool');

// ======================== GESTIÓN DE PROMOCIONES ========================

// Listar promociones (Admin)
const listarPromociones = async (req, res) => {
    try {
        const { activo, tipo_descuento, desde, hasta, busqueda } = req.query;
        
        let query = `
            SELECT 
                p.*,
                CASE 
                    WHEN u.usuarioid IS NOT NULL THEN u.nombres || ' ' || u.apellidos
                    ELSE 'Sistema'
                END as creador,
                COALESCE(pu_stats.total_usos, 0) as total_usos,
                CASE 
                    WHEN p.fecha_fin < CURRENT_TIMESTAMP THEN 'Expirada'
                    WHEN p.fecha_inicio > CURRENT_TIMESTAMP THEN 'Programada'
                    WHEN p.activo = false THEN 'Inactiva'
                    WHEN p.limite_usos IS NOT NULL AND p.usos_actuales >= p.limite_usos THEN 'Agotada'
                    ELSE 'Activa'
                END as estado_promocion
            FROM promocion p
            LEFT JOIN usuario u ON p.usuarioid_creador = u.usuarioid
            LEFT JOIN (
                SELECT 
                    promocionid,
                    COUNT(*) as total_usos
                FROM promocion_uso 
                GROUP BY promocionid
            ) pu_stats ON p.promocionid = pu_stats.promocionid
            WHERE 1=1
        `;
        
        const params = [];
        
        if (activo !== undefined) {
            query += ` AND p.activo = $${params.length + 1}`;
            params.push(activo === 'true');
        }
        
        if (tipo_descuento) {
            query += ` AND p.tipo_descuento = $${params.length + 1}`;
            params.push(tipo_descuento);
        }
        
        if (desde) {
            query += ` AND p.fecha_creacion >= $${params.length + 1}`;
            params.push(desde);
        }
        
        if (hasta) {
            query += ` AND p.fecha_creacion <= $${params.length + 1}`;
            params.push(hasta);
        }
        
        if (busqueda) {
            query += ` AND (p.codigo ILIKE $${params.length + 1} OR p.nombre ILIKE $${params.length + 1})`;
            params.push(`%${busqueda}%`);
        }
        
        query += ` ORDER BY p.fecha_creacion DESC`;
        
        const result = await pool.query(query, params);
        res.status(200).json(result.rows);
    } catch (err) {
        console.error('Error al listar promociones:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Obtener promoción por ID
const obtenerPromocion = async (req, res) => {
    try {
        const { id } = req.params;
        
        // Obtener promoción principal CON NOMBRE COMPLETO DEL CREADOR
        const promocionResult = await pool.query(`
            SELECT 
                p.*,
                CASE 
                    WHEN u.usuarioid IS NOT NULL THEN u.nombres || ' ' || u.apellidos
                    ELSE 'Sistema'
                END as creador
            FROM promocion p
            LEFT JOIN usuario u ON p.usuarioid_creador = u.usuarioid
            WHERE p.promocionid = $1
        `, [id]);
        
        if (promocionResult.rows.length === 0) {
            return res.status(404).json({ error: 'Promoción no encontrada' });
        }
        
        const promocionData = promocionResult.rows[0];
        
        // Obtener categorías aplicables
        const categoriasResult = await pool.query(`
            SELECT c.* FROM categoria c
            JOIN promocion_categoria pc ON c.categoriaid = pc.categoriaid
            WHERE pc.promocionid = $1
        `, [id]);
        
        // Obtener productos aplicables
        const productosResult = await pool.query(`
            SELECT p.* FROM producto p
            JOIN promocion_producto pp ON p.productoid = pp.productoid
            WHERE pp.promocionid = $1
        `, [id]);
        
        // Obtener usuarios autorizados (si aplica)
        const usuariosResult = await pool.query(`
            SELECT u.usuarioid, u.nombres, u.apellidos, u.email 
            FROM usuario u
            JOIN promocion_usuario pu ON u.usuarioid = pu.usuarioid
            WHERE pu.promocionid = $1
        `, [id]);
        
        // Obtener estadísticas de uso
        const estadisticasResult = await pool.query(`
            SELECT 
                COUNT(*) as total_usos,
                COUNT(DISTINCT usuarioid) as usuarios_unicos,
                COALESCE(SUM(monto_descuento), 0) as descuento_total,
                COALESCE(AVG(monto_descuento), 0) as descuento_promedio,
                MAX(fecha_uso) as ultimo_uso,
                MIN(fecha_uso) as primer_uso
            FROM promocion_uso
            WHERE promocionid = $1
        `, [id]);
        
        const estadisticas = estadisticasResult.rows[0];
        
        // RESPUESTA CON DATOS MEJORADOS
        res.status(200).json({
            promocion: {
                ...promocionData,
                usos_actuales: parseInt(estadisticas.total_usos) || 0,
                usuarios_unicos: parseInt(estadisticas.usuarios_unicos) || 0,
                monto_total_descuento: parseFloat(estadisticas.descuento_total) || 0,
                monto_promedio_descuento: parseFloat(estadisticas.descuento_promedio) || 0,
                ultimo_uso: estadisticas.ultimo_uso,
                primer_uso: estadisticas.primer_uso
            },
            categorias: categoriasResult.rows,
            productos: productosResult.rows,
            usuarios: usuariosResult.rows,
            estadisticas: {
                ...estadisticas,
                total_usos: parseInt(estadisticas.total_usos) || 0,
                usuarios_unicos: parseInt(estadisticas.usuarios_unicos) || 0,
                monto_total_descuento: parseFloat(estadisticas.descuento_total) || 0,
                monto_promedio_descuento: parseFloat(estadisticas.descuento_promedio) || 0,
                ventas_generadas: parseInt(estadisticas.total_usos) || 0
            }
        });
        
    } catch (err) {
        console.error('Error al obtener promoción:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Crear nueva promoción
const crearPromocion = async (req, res) => {
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');
        
        const {
            codigo,
            nombre,
            descripcion,
            tipo_descuento,
            valor_descuento,
            descuento_maximo,
            monto_minimo_compra,
            fecha_inicio,
            fecha_fin,
            limite_usos,
            limite_por_usuario,
            activo,
            visible_publico,
            codigo_automatico,
            categorias = [],
            productos = [],
            usuarios = []
        } = req.body;
        
        // OBTENER EL ID DEL USUARIO AUTENTICADO
        const usuarioid_creador = req.user?.id || req.user?.usuarioid || req.user?.sub;
        
        if (!usuarioid_creador) {
            await client.query('ROLLBACK');
            return res.status(401).json({ 
                error: 'Usuario no autenticado correctamente'
            });
        }
        
        // Validaciones básicas
        if (!codigo || !nombre || !tipo_descuento || valor_descuento === undefined) {
            await client.query('ROLLBACK');
            return res.status(400).json({ 
                error: 'Campos requeridos: código, nombre, tipo_descuento, valor_descuento' 
            });
        }
        
        // Verificar que el usuario creador existe en la base de datos
        const usuarioCheck = await client.query(
            'SELECT usuarioid, nombres, apellidos, email FROM usuario WHERE usuarioid = $1 AND estado = $2',
            [usuarioid_creador, 'Activo']
        );
        
        if (usuarioCheck.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ 
                error: 'Usuario creador no encontrado o inactivo',
                usuarioid_creador 
            });
        }
        
        const creador = usuarioCheck.rows[0];
        
        // Validar que el código no exista
        const codigoExiste = await client.query(
            'SELECT promocionid FROM promocion WHERE UPPER(codigo) = UPPER($1)',
            [codigo]
        );
        
        if (codigoExiste.rows.length > 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'El código de promoción ya existe' });
        }
        
        // Validar fechas
        if (new Date(fecha_inicio) >= new Date(fecha_fin)) {
            await client.query('ROLLBACK');
            return res.status(400).json({ 
                error: 'La fecha de inicio debe ser anterior a la fecha de fin' 
            });
        }
        
        // Crear promoción con el usuarioid_creador correcto
        const promocionResult = await client.query(`
            INSERT INTO promocion (
                codigo, nombre, descripcion, tipo_descuento, valor_descuento,
                descuento_maximo, monto_minimo_compra, fecha_inicio, fecha_fin,
                limite_usos, limite_por_usuario, activo, visible_publico,
                codigo_automatico, usuarioid_creador
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
            RETURNING promocionid, codigo, nombre
        `, [
            codigo, nombre, descripcion, tipo_descuento, valor_descuento,
            descuento_maximo || null, monto_minimo_compra || 0, 
            fecha_inicio, fecha_fin, limite_usos || null, 
            limite_por_usuario || 1, activo !== false, visible_publico === true,
            codigo_automatico === true, usuarioid_creador
        ]);
        
        const promocionCreada = promocionResult.rows[0];
        const promocionid = promocionCreada.promocionid;
        
        // Asignar categorías
        if (categorias && categorias.length > 0) {
            for (const categoriaid of categorias) {
                await client.query(
                    'INSERT INTO promocion_categoria (promocionid, categoriaid) VALUES ($1, $2)',
                    [promocionid, categoriaid]
                );
            }
        }
        
        // Asignar productos
        if (productos && productos.length > 0) {
            for (const productoid of productos) {
                await client.query(
                    'INSERT INTO promocion_producto (promocionid, productoid) VALUES ($1, $2)',
                    [promocionid, productoid]
                );
            }
        }
        
        // Asignar usuarios autorizados
        if (usuarios && usuarios.length > 0) {
            for (const usuarioid of usuarios) {
                await client.query(
                    'INSERT INTO promocion_usuario (promocionid, usuarioid) VALUES ($1, $2)',
                    [promocionid, usuarioid]
                );
            }
        }
        
        await client.query('COMMIT');
        
        res.status(201).json({
            success: true,
            message: 'Promoción creada con éxito',
            data: {
                promocionid,
                codigo: promocionCreada.codigo,
                nombre: promocionCreada.nombre,
                creador: {
                    usuarioid: creador.usuarioid,
                    nombres: creador.nombres,
                    apellidos: creador.apellidos,
                    email: creador.email
                }
            }
        });
        
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error al crear promoción:');
        res.status(500).json({ 
            error: 'Error en el servidor'
        });
    } finally {
        client.release();
    }
};

// Actualizar promoción
const actualizarPromocion = async (req, res) => {
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');
        
        const { id } = req.params;
        const {
            nombre,
            descripcion,
            tipo_descuento,
            valor_descuento,
            descuento_maximo,
            monto_minimo_compra,
            fecha_inicio,
            fecha_fin,
            limite_usos,
            limite_por_usuario,
            activo,
            visible_publico,
            codigo_automatico,
            categorias = [],
            productos = [],
            usuarios = []
        } = req.body;
        
        // Actualizar promoción principal
        await client.query(`
            UPDATE promocion SET
                nombre = $1,
                descripcion = $2,
                tipo_descuento = $3,
                valor_descuento = $4,
                descuento_maximo = $5,
                monto_minimo_compra = $6,
                fecha_inicio = $7,
                fecha_fin = $8,
                limite_usos = $9,
                limite_por_usuario = $10,
                activo = $11,
                visible_publico = $12,
                codigo_automatico = $13,
                fecha_actualizacion = CURRENT_TIMESTAMP
            WHERE promocionid = $14
        `, [
            nombre, descripcion, tipo_descuento, valor_descuento,
            descuento_maximo, monto_minimo_compra, fecha_inicio, fecha_fin,
            limite_usos, limite_por_usuario, activo, visible_publico,
            codigo_automatico, id
        ]);
        
        // Actualizar relaciones
        await client.query('DELETE FROM promocion_categoria WHERE promocionid = $1', [id]);
        await client.query('DELETE FROM promocion_producto WHERE promocionid = $1', [id]);
        await client.query('DELETE FROM promocion_usuario WHERE promocionid = $1', [id]);
        
        // Re-asignar categorías
        for (const categoriaid of categorias) {
            await client.query(
                'INSERT INTO promocion_categoria (promocionid, categoriaid) VALUES ($1, $2)',
                [id, categoriaid]
            );
        }
        
        // Re-asignar productos
        for (const productoid of productos) {
            await client.query(
                'INSERT INTO promocion_producto (promocionid, productoid) VALUES ($1, $2)',
                [id, productoid]
            );
        }
        
        // Re-asignar usuarios
        for (const usuarioid of usuarios) {
            await client.query(
                'INSERT INTO promocion_usuario (promocionid, usuarioid) VALUES ($1, $2)',
                [id, usuarioid]
            );
        }
        
        await client.query('COMMIT');
        
        res.status(200).json({ message: 'Promoción actualizada con éxito' });
        
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error al actualizar promoción:');
        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

// Eliminar promoción
const eliminarPromocion = async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar si la promoción tiene usos
        const usosResult = await pool.query(
            'SELECT COUNT(*) FROM promocion_uso WHERE promocionid = $1',
            [id]
        );
        
        if (parseInt(usosResult.rows[0].count) > 0) {
            // Si tiene usos, solo desactivar
            await pool.query(
                'UPDATE promocion SET activo = false WHERE promocionid = $1',
                [id]
            );
            return res.status(200).json({ 
                message: 'Promoción desactivada (no se puede eliminar porque ya tiene usos)' 
            });
        }
        
        // Si no tiene usos, eliminar completamente
        await pool.query('DELETE FROM promocion WHERE promocionid = $1', [id]);
        
        res.status(200).json({ message: 'Promoción eliminada con éxito' });
    } catch (err) {
        console.error('Error al eliminar promoción:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// ======================== FUNCIONES PARA LA TIENDA ========================

// Validar código de promoción (para la tienda)
const validarCodigoPromocion = async (req, res) => {
    try {
        const { codigo } = req.params;
        const { carrito, usuario_id } = req.body; // carrito = [{ productoid, cantidad, precio }]
        
        const promocion = await validarPromocionInternal(codigo, carrito, usuario_id);
        
        if (!promocion.valida) {
            return res.status(400).json({ error: promocion.error });
        }
        
        res.status(200).json({
            valida: true,
            promocion: promocion.promocion,
            descuento_calculado: promocion.descuento_calculado
        });
        
    } catch (err) {
        console.error('Error al validar código promoción:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Listar promociones públicas activas (para mostrar en la tienda)
const listarPromocionesPublicas = async (req, res) => {
    try {
        const query = `
            SELECT 
                promocionid,
                codigo,
                nombre,
                descripcion,
                tipo_descuento,
                valor_descuento,
                descuento_maximo,
                monto_minimo_compra,
                fecha_fin
            FROM promocion
            WHERE activo = true
            AND visible_publico = true
            AND fecha_inicio <= CURRENT_TIMESTAMP
            AND fecha_fin > CURRENT_TIMESTAMP
            AND (limite_usos IS NULL OR usos_actuales < limite_usos)
            ORDER BY fecha_creacion DESC
        `;
        
        const result = await pool.query(query);
        res.status(200).json(result.rows);
    } catch (err) {
        console.error('Error al listar promociones públicas:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Función interna para validar promoción
const validarPromocionInternal = async (codigo, carrito, usuario_id, db = pool) => {
    try {
        // Obtener promoción
        const promocionResult = await db.query(`
            SELECT * FROM promocion 
            WHERE codigo = $1 AND activo = true
        `, [codigo]);
        
        if (promocionResult.rows.length === 0) {
            return { valida: false, error: 'Código de promoción no válido' };
        }
        
        const promocion = promocionResult.rows[0];
        
        // Validar fechas
        const ahora = new Date();
        if (new Date(promocion.fecha_inicio) > ahora || new Date(promocion.fecha_fin) < ahora) {
            return { valida: false, error: 'El código de promoción ha expirado o aún no está vigente' };
        }
        
        // Validar límite de usos globales
        if (promocion.limite_usos && promocion.usos_actuales >= promocion.limite_usos) {
            return { valida: false, error: 'El código de promoción ha alcanzado su límite de usos' };
        }
        
        // Validar límite por usuario
        if (usuario_id && promocion.limite_por_usuario) {
            const usosUsuarioResult = await db.query(
                'SELECT COUNT(*) FROM promocion_uso WHERE promocionid = $1 AND usuarioid = $2',
                [promocion.promocionid, usuario_id]
            );
            
            if (parseInt(usosUsuarioResult.rows[0].count) >= promocion.limite_por_usuario) {
                return { valida: false, error: 'Ya has alcanzado el límite de usos para este código' };
            }
        }
        
        // Validar restricciones de usuario específico
        const usuariosResult = await db.query(
            'SELECT COUNT(*) FROM promocion_usuario WHERE promocionid = $1',
            [promocion.promocionid]
        );
        
        if (parseInt(usuariosResult.rows[0].count) > 0 && usuario_id) {
            const usuarioAutorizadoResult = await db.query(
                'SELECT COUNT(*) FROM promocion_usuario WHERE promocionid = $1 AND usuarioid = $2',
                [promocion.promocionid, usuario_id]
            );
            
            if (parseInt(usuarioAutorizadoResult.rows[0].count) === 0) {
                return { valida: false, error: 'Este código no está disponible para tu usuario' };
            }
        }
        
        // Calcular total del carrito y validar monto mínimo
        let totalCarrito = 0;
        let productosAplicables = [];
        
        for (const item of carrito) {
            const subtotal = item.cantidad * Math.round(Number(item.precio) * 100);
            totalCarrito += subtotal;
            
            // Verificar si el producto es aplicable
            const esAplicable = await verificarProductoAplicable(promocion.promocionid, item.productoid, db);
            if (esAplicable) {
                productosAplicables.push({ ...item, subtotal });
            }
        }
        
        if (totalCarrito < Math.round(Number(promocion.monto_minimo_compra) * 100)) {
            return { 
                valida: false, 
                error: `El monto mínimo de compra para este código es $${promocion.monto_minimo_compra}` 
            };
        }
        
        // Si hay restricciones de productos/categorías y no hay productos aplicables
        const tieneRestricciones = await verificarTieneRestricciones(promocion.promocionid, db);
        if (tieneRestricciones && productosAplicables.length === 0) {
            return { 
                valida: false, 
                error: 'Este código no es aplicable a los productos en tu carrito' 
            };
        }
        
        // Calcular descuento
        const baseCalculo = tieneRestricciones ? 
            productosAplicables.reduce((sum, item) => sum + item.subtotal, 0) : 
            totalCarrito;
            
        // Centavos enteros y porcentaje en centésimas para el resumen y el cobro.
        const valor = Math.round(Number(promocion.valor_descuento) * 100);
        let descuento = 0;
        if (promocion.tipo_descuento === 'porcentaje') {
            descuento = Math.round(baseCalculo * valor / 10000);
            if (promocion.descuento_maximo != null)
                descuento = Math.min(descuento, Math.round(Number(promocion.descuento_maximo) * 100));
        } else if (promocion.tipo_descuento === 'monto_fijo') {
            descuento = Math.min(valor, baseCalculo);
        }
        if (!Number.isSafeInteger(descuento) || descuento < 0 || descuento > baseCalculo)
            return { valida: false, error: 'Descuento inválido' };
        return {
            valida: true,
            promocion,
            descuento_calculado: descuento / 100,
            base_calculo: baseCalculo / 100
        };
        
    } catch (err) {
        console.error('Error en validarPromocionInternal:');
        return { valida: false, error: 'Error interno del servidor' };
    }
};

// Función auxiliar para verificar si un producto es aplicable
const verificarProductoAplicable = async (promocionid, productoid, db) => {
    // Verificar si hay restricciones de productos
    const productoDirectoResult = await db.query(
        'SELECT COUNT(*) FROM promocion_producto WHERE promocionid = $1 AND productoid = $2',
        [promocionid, productoid]
    );
    
    if (parseInt(productoDirectoResult.rows[0].count) > 0) {
        return true;
    }
    
    // Verificar restricciones de categoría
    const categoriaResult = await db.query(`
        SELECT COUNT(*) FROM promocion_categoria pc
        JOIN producto p ON pc.categoriaid = p.categoriaid
        WHERE pc.promocionid = $1 AND p.productoid = $2
    `, [promocionid, productoid]);
    
    return parseInt(categoriaResult.rows[0].count) > 0;
};

// Función auxiliar para verificar si la promoción tiene restricciones
const verificarTieneRestricciones = async (promocionid, db) => {
    const productosResult = await db.query(
        'SELECT COUNT(*) FROM promocion_producto WHERE promocionid = $1',
        [promocionid]
    );
    
    const categoriasResult = await db.query(
        'SELECT COUNT(*) FROM promocion_categoria WHERE promocionid = $1',
        [promocionid]
    );
    
    return parseInt(productosResult.rows[0].count) > 0 || parseInt(categoriasResult.rows[0].count) > 0;
};

// Registrar uso de promoción (llamar al completar venta)
const registrarUsoPromocion = async (promocionid, usuarioid, ventaid, monto_descuento) => {
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');
        
        // Registrar uso
        await client.query(`
            INSERT INTO promocion_uso (promocionid, usuarioid, ventaid, monto_descuento)
            VALUES ($1, $2, $3, $4)
        `, [promocionid, usuarioid, ventaid, monto_descuento]);
        
        // Incrementar contador de usos
        await client.query(`
            UPDATE promocion SET usos_actuales = usos_actuales + 1
            WHERE promocionid = $1
        `, [promocionid]);
        
        await client.query('COMMIT');
        
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
};

// Estadísticas de promociones
const obtenerEstadisticasPromociones = async (req, res) => {
    try {
        const { desde, hasta } = req.query;
        
        let filtroFecha = '';
        const params = [];
        
        if (desde && hasta) {
            filtroFecha = 'WHERE pu.fecha_uso BETWEEN $1 AND $2';
            params.push(desde, hasta);
        }
        
        // Estadísticas generales
        const generalResult = await pool.query(`
            SELECT 
                COUNT(DISTINCT p.promocionid) as total_promociones,
                COUNT(DISTINCT CASE WHEN p.activo = true THEN p.promocionid END) as promociones_activas,
                COUNT(pu.usoid) as total_usos,
                SUM(pu.monto_descuento) as descuento_total,
                COUNT(DISTINCT pu.usuarioid) as usuarios_beneficiados
            FROM promocion p
            LEFT JOIN promocion_uso pu ON p.promocionid = pu.promocionid
            ${filtroFecha}
        `, params);
        
        // Top promociones más usadas
        const topPromocionesResult = await pool.query(`
            SELECT 
                p.codigo,
                p.nombre,
                COUNT(pu.usoid) as total_usos,
                SUM(pu.monto_descuento) as descuento_total
            FROM promocion p
            LEFT JOIN promocion_uso pu ON p.promocionid = pu.promocionid
            ${filtroFecha}
            GROUP BY p.promocionid, p.codigo, p.nombre
            ORDER BY total_usos DESC
            LIMIT 10
        `, params);
        
        res.status(200).json({
            estadisticas_generales: generalResult.rows[0],
            top_promociones: topPromocionesResult.rows
        });
        
    } catch (err) {
        console.error('Error al obtener estadísticas:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const verificarCodigoDisponible = async (req, res) => {
    try {
        const { codigo } = req.params;
        
        const result = await pool.query(
            'SELECT promocionid FROM promocion WHERE codigo = $1',
            [codigo]
        );
        
        res.status(200).json({ 
            disponible: result.rows.length === 0,
            mensaje: result.rows.length === 0 ? 'Código disponible' : 'Código ya existe'
        });
    } catch (err) {
        console.error('Error al verificar código:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Obtener historial de usos de una promoción
const obtenerHistorialUsos = async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await pool.query(`
            SELECT 
                pu.usoid,
                pu.usuarioid,
                pu.ventaid,
                pu.monto_descuento,
                pu.fecha_uso,
                u.nombres as cliente_nombres,
                u.apellidos as cliente_apellidos,
                u.email as cliente_email,
                v.nventa,
                v.subtotal as subtotal_venta
            FROM promocion_uso pu
            JOIN usuario u ON pu.usuarioid = u.usuarioid
            LEFT JOIN venta v ON pu.ventaid = v.ventaid
            WHERE pu.promocionid = $1
            ORDER BY pu.fecha_uso DESC
        `, [id]);
        
        // Formatear resultados para asegurar tipos correctos
        const historial = result.rows.map(row => ({
            ...row,
            subtotal_venta: parseFloat(row.subtotal_venta) || 0,
            monto_descuento: parseFloat(row.monto_descuento) || 0
        }));
        
        res.status(200).json(historial);
    } catch (err) {
        console.error('Error al obtener historial:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Aplicar promoción automática
const aplicarPromocionAutomatica = async (req, res) => {
    try {
        const { carrito, usuario_id } = req.body;
        
        // Buscar promociones automáticas activas
        const promocionesResult = await pool.query(`
            SELECT * FROM promocion 
            WHERE activo = true 
            AND codigo_automatico = true
            AND fecha_inicio <= CURRENT_TIMESTAMP 
            AND fecha_fin > CURRENT_TIMESTAMP
            AND (limite_usos IS NULL OR usos_actuales < limite_usos)
            ORDER BY valor_descuento DESC
        `);
        
        let mejorPromocion = null;
        let mayorDescuento = 0;
        
        // Evaluar cada promoción automática
        for (const promocion of promocionesResult.rows) {
            const validacion = await validarPromocionInternal(promocion.codigo, carrito, usuario_id);
            if (validacion.valida && validacion.descuento_calculado > mayorDescuento) {
                mejorPromocion = validacion;
                mayorDescuento = validacion.descuento_calculado;
            }
        }
        
        if (mejorPromocion) {
            res.status(200).json({
                aplicada: true,
                promocion_aplicada: mejorPromocion.promocion,
                descuento_calculado: mejorPromocion.descuento_calculado,
                promocion: mejorPromocion.promocion,
                descuento: mejorPromocion.descuento_calculado
            });
        } else {
            res.status(200).json({ aplicada: false });
        }
        
    } catch (err) {
        console.error('Error al aplicar promoción automática:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

module.exports = {
    // Admin
    listarPromociones,
    obtenerPromocion,
    crearPromocion,
    actualizarPromocion,
    eliminarPromocion,
    obtenerEstadisticasPromociones,
    
    // Tienda
    validarCodigoPromocion,
    listarPromocionesPublicas,
    
    // Funciones internas
    validarPromocionInternal,
    registrarUsoPromocion,

    // Adicionales
    verificarCodigoDisponible,
    obtenerHistorialUsos,
    aplicarPromocionAutomatica
};
