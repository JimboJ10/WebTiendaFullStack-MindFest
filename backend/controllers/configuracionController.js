const pool = require('../db/pool');

// ======================== CONFIGURACIÓN DEL SISTEMA ========================

const test_conexion = async (req, res) => {
    try {
        
        // Probar conexión a base de datos
        const pool = require('../db/pool');
        const result = await pool.query('SELECT NOW() as fecha_actual');
        
        res.status(200).json({
            message: 'Configuración funcionando correctamente',
            timestamp: new Date(),
            bd_conexion: 'OK',
            fecha_bd: result.rows[0].fecha_actual
        });
        
    } catch (err) {
        console.error('❌ Error en test de configuración:', err);
        res.status(500).json({ 
            error: 'Error en servidor de configuración',
            detalle: err.message 
        });
    }
};

// Obtener todas las configuraciones por categoría
const obtenerConfiguraciones = async (req, res) => {
    try {
        const { categoria } = req.params;
        
        let query = `
            SELECT 
                configuracionid,
                clave,
                valor,
                tipo,
                categoria,
                nombre,
                descripcion,
                opciones_json,
                validacion_regex,
                requerido,
                visible,
                orden_visualizacion,
                fecha_modificacion,
                estado
            FROM configuracion_sistema
            WHERE estado = 'Activo' AND visible = true
        `;
        
        const params = [];
        
        if (categoria && categoria !== 'todas') {
            query += ` AND categoria = $1`;
            params.push(categoria);
        }
        
        query += ` ORDER BY categoria, orden_visualizacion, nombre`;
        
        const result = await pool.query(query, params);
        
        // Organizar por categorías
        const configuraciones = {};
        result.rows.forEach(config => {
            if (!configuraciones[config.categoria]) {
                configuraciones[config.categoria] = [];
            }
            configuraciones[config.categoria].push(config);
        });
        res.status(200).json(configuraciones);
        
    } catch (err) {
        console.error('❌ Error en obtenerConfiguraciones:', err);
        res.status(500).json({ 
            error: 'Error en el servidor',
            detalle: err.message 
        });
    }
};

// Obtener configuración específica por clave
const obtenerConfiguracionPorClave = async (req, res) => {
    try {
        const { clave } = req.params;
        
        const result = await pool.query(`
            SELECT * FROM configuracion_sistema 
            WHERE clave = $1 AND estado = 'Activo'
        `, [clave]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Configuración no encontrada' });
        }
        
        res.status(200).json(result.rows[0]);
    } catch (err) {
        console.error('Error al obtener configuración:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Actualizar configuraciones
const actualizarConfiguraciones = async (req, res) => {
    const client = await pool.connect();
    
    try {
        const { configuraciones } = req.body;
        const usuarioid = req.user.id;
        const ip_address = req.ip || req.connection.remoteAddress;
        
        if (!configuraciones || !Array.isArray(configuraciones)) {
            return res.status(400).json({ error: 'Datos de configuraciones inválidos' });
        }
        
        await client.query('BEGIN');
        
        const resultados = [];
        
        for (const config of configuraciones) {
            const { clave, valor } = config;
            
            if (!clave) {
                continue;
            }
            
            // Validar que la configuración existe
            const existeConfig = await client.query(
                'SELECT configuracionid, tipo, validacion_regex FROM configuracion_sistema WHERE clave = $1',
                [clave]
            );
            
            if (existeConfig.rows.length === 0) {
                resultados.push({
                    clave,
                    estado: 'error',
                    mensaje: 'Configuración no encontrada'
                });
                continue;
            }
            
            const configData = existeConfig.rows[0];
            
            // Validar el valor según el tipo
            const validacion = validarValorConfiguracion(valor, configData.tipo, configData.validacion_regex);
            if (!validacion.valido) {
                resultados.push({
                    clave,
                    estado: 'error',
                    mensaje: validacion.mensaje
                });
                continue;
            }
            
            // Actualizar la configuración
            await client.query(`
                UPDATE configuracion_sistema 
                SET valor = $1, usuarioid_modificacion = $2, fecha_modificacion = CURRENT_TIMESTAMP
                WHERE clave = $3
            `, [valor, usuarioid, clave]);
            
            resultados.push({
                clave,
                estado: 'success',
                mensaje: 'Configuración actualizada correctamente'
            });
        }
        
        await client.query('COMMIT');
        
        res.status(200).json({
            message: 'Configuraciones procesadas',
            resultados
        });
        
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error al actualizar configuraciones:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

// Función para validar valores de configuración
const validarValorConfiguracion = (valor, tipo, regex) => {
    if (valor === null || valor === undefined || valor === '') {
        return { valido: true }; // Permitir valores vacíos
    }
    
    switch (tipo) {
        case 'number':
            if (isNaN(valor) || isNaN(parseFloat(valor))) {
                return { valido: false, mensaje: 'Debe ser un número válido' };
            }
            break;
            
        case 'boolean':
            if (valor !== 'true' && valor !== 'false' && valor !== true && valor !== false) {
                return { valido: false, mensaje: 'Debe ser verdadero o falso' };
            }
            break;
            
        case 'email':
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(valor)) {
                return { valido: false, mensaje: 'Debe ser un email válido' };
            }
            break;
            
        case 'url':
            try {
                new URL(valor);
            } catch (e) {
                return { valido: false, mensaje: 'Debe ser una URL válida' };
            }
            break;
            
        case 'json':
            try {
                JSON.parse(valor);
            } catch (e) {
                return { valido: false, mensaje: 'Debe ser un JSON válido' };
            }
            break;
    }
    
    // Validación con regex personalizada
    if (regex && !new RegExp(regex).test(valor)) {
        return { valido: false, mensaje: 'Formato no válido' };
    }
    
    return { valido: true };
};

// Obtener categorías de configuración
const obtenerCategorias = async (req, res) => {
    try {
        
        // Verificar que la tabla existe
        const tablaExiste = await pool.query(`
            SELECT EXISTS (
                SELECT FROM information_schema.tables 
                WHERE table_name = 'configuracion_sistema'
            );
        `);
        
        if (!tablaExiste.rows[0].exists) {
            return res.status(500).json({ 
                error: 'Tabla configuracion_sistema no existe',
                solucion: 'Ejecutar el script SQL para crear las tablas'
            });
        }
        
        // Verificar datos en la tabla
        const conteoRegistros = await pool.query(`
            SELECT COUNT(*) as total FROM configuracion_sistema
        `);
        
        if (conteoRegistros.rows[0].total === '0') {
            return res.status(200).json([{
                categoria: 'sin_datos',
                total_configuraciones: 0,
                configuraciones_requeridas: 0,
                mensaje: 'No hay configuraciones. Ejecutar INSERT del script SQL.'
            }]);
        }
        
        // Consulta original
        const result = await pool.query(`
            SELECT 
                categoria,
                COUNT(*) as total_configuraciones,
                COUNT(CASE WHEN requerido = true THEN 1 END) as configuraciones_requeridas
            FROM configuracion_sistema 
            WHERE estado = 'Activo' AND visible = true
            GROUP BY categoria
            ORDER BY categoria
        `);
        res.status(200).json(result.rows);
        
    } catch (err) {
        console.error('❌ Error en obtenerCategorias:', err);
        res.status(500).json({ 
            error: 'Error en el servidor',
            detalle: err.message,
            stack: err.stack
        });
    }
};

// Resetear configuración a valor por defecto
const resetearConfiguracion = async (req, res) => {
    try {
        const { clave } = req.params;
        const usuarioid = req.user.id;
        
        // Aquí deberías tener un mapeo de valores por defecto
        const valoresPorDefecto = {
            'empresa_nombre': 'WebTienda',
            'empresa_slogan': 'Tu tienda online de confianza',
            'tienda_activa': 'true',
            'productos_por_pagina': '12',
            'stock_minimo_alerta': '5',
            'iva_porcentaje': '12',
            'comision_paypal': '3.5',
            'permitir_registro_clientes': 'true',
            'precio_envio_gratis': '50',
            'tiempo_sesion_carrito': '24',
            'mostrar_productos_agotados': 'true',
            'generar_asientos_automaticos': 'true',
            'aprobar_asientos_automaticos': 'true',
            'email_notificaciones': 'true',
            'notificar_nuevas_ventas': 'true',
            'notificar_stock_bajo': 'true',
            'intentos_login_maximos': '5',
            'tiempo_bloqueo_minutos': '30',
            'longitud_minima_password': '8',
            'requerir_password_compleja': 'true',
            'session_timeout_minutos': '120',
            'habilitar_2fa': 'false'
        };
        
        const valorDefecto = valoresPorDefecto[clave];
        if (!valorDefecto) {
            return res.status(400).json({ error: 'No hay valor por defecto para esta configuración' });
        }
        
        await pool.query(`
            UPDATE configuracion_sistema 
            SET valor = $1, usuarioid_modificacion = $2, fecha_modificacion = CURRENT_TIMESTAMP
            WHERE clave = $3
        `, [valorDefecto, usuarioid, clave]);
        
        res.status(200).json({ 
            message: 'Configuración reseteada a valor por defecto',
            clave,
            valor: valorDefecto
        });
        
    } catch (err) {
        console.error('Error al resetear configuración:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// ======================== NOTIFICACIONES DEL SISTEMA ========================

// Crear notificación del sistema
const crearNotificacion = async (req, res) => {
    try {
        const {
            titulo,
            mensaje,
            tipo,
            categoria,
            dirigido_a = 'todos',
            fecha_expiracion,
            prioritario = false,
            accion_url,
            metadata_json
        } = req.body;
        
        const usuarioid_origen = req.user.id;
        
        const result = await pool.query(`
            INSERT INTO notificacion_sistema (
                titulo, mensaje, tipo, categoria, dirigido_a,
                usuarioid_origen, fecha_expiracion, prioritario,
                accion_url, metadata_json
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            RETURNING *
        `, [
            titulo, mensaje, tipo, categoria, dirigido_a,
            usuarioid_origen, fecha_expiracion, prioritario,
            accion_url, metadata_json
        ]);
        
        res.status(201).json({
            message: 'Notificación creada exitosamente',
            notificacion: result.rows[0]
        });
        
    } catch (err) {
        console.error('Error al crear notificación:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Listar notificaciones activas
const listarNotificaciones = async (req, res) => {
    try {
        const { tipo, categoria } = req.params;
        const { solo_activas = 'true' } = req.query;
        
        let query = `
            SELECT 
                n.*,
                u.nombres || ' ' || u.apellidos as creador_nombre,
                (SELECT COUNT(*) FROM notificacion_usuario nu WHERE nu.notificacionid = n.notificacionid) as total_lecturas
            FROM notificacion_sistema n
            LEFT JOIN usuario u ON n.usuarioid_origen = u.usuarioid
            WHERE 1=1
        `;
        
        const params = [];
        
        if (solo_activas === 'true') {
            query += ` AND n.activo = true AND (n.fecha_expiracion IS NULL OR n.fecha_expiracion > CURRENT_TIMESTAMP)`;
        }
        
        if (tipo) {
            query += ` AND n.tipo = $${params.length + 1}`;
            params.push(tipo);
        }
        
        if (categoria) {
            query += ` AND n.categoria = $${params.length + 1}`;
            params.push(categoria);
        }
        
        query += ` ORDER BY n.prioritario DESC, n.fecha_creacion DESC`;
        
        const result = await pool.query(query, params);
        res.status(200).json(result.rows);
        
    } catch (err) {
        console.error('Error al listar notificaciones:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Marcar notificación como leída
const marcarNotificacionLeida = async (req, res) => {
    try {
        const { notificacionid } = req.params;
        const usuarioid = req.user.id;
        
        await pool.query(`
            INSERT INTO notificacion_usuario (notificacionid, usuarioid)
            VALUES ($1, $2)
            ON CONFLICT (notificacionid, usuarioid) DO NOTHING
        `, [notificacionid, usuarioid]);
        
        res.status(200).json({ message: 'Notificación marcada como leída' });
        
    } catch (err) {
        console.error('Error al marcar notificación como leída:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Obtener notificaciones para un usuario específico
const obtenerNotificacionesUsuario = async (req, res) => {
    try {
        const usuarioid = req.user.id;
        const { solo_no_leidas = 'false' } = req.params;
        
        let query = `
            SELECT 
                n.*,
                u.nombres || ' ' || u.apellidos as creador_nombre,
                CASE WHEN nu.usuarioid IS NOT NULL THEN true ELSE false END as leida,
                nu.fecha_lectura
            FROM notificacion_sistema n
            LEFT JOIN usuario u ON n.usuarioid_origen = u.usuarioid
            LEFT JOIN notificacion_usuario nu ON n.notificacionid = nu.notificacionid AND nu.usuarioid = $1
            WHERE n.activo = true 
            AND (n.fecha_expiracion IS NULL OR n.fecha_expiracion > CURRENT_TIMESTAMP)
            AND (n.dirigido_a = 'todos' OR n.dirigido_a = (
                SELECT CASE 
                    WHEN EXISTS(SELECT 1 FROM empleado WHERE usuarioid = $1) THEN 'empleados'
                    ELSE 'clientes'
                END
            ))
        `;
        
        const params = [usuarioid];
        
        if (solo_no_leidas === 'true') {
            query += ` AND nu.usuarioid IS NULL`;
        }
        
        query += ` ORDER BY n.prioritario DESC, n.fecha_creacion DESC LIMIT 50`;
        
        const result = await pool.query(query, params);
        res.status(200).json(result.rows);
        
    } catch (err) {
        console.error('Error al obtener notificaciones del usuario:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Desactivar notificación
const desactivarNotificacion = async (req, res) => {
    try {
        const { notificacionid } = req.params;
        
        await pool.query(`
            UPDATE notificacion_sistema 
            SET activo = false, fecha_modificacion = CURRENT_TIMESTAMP
            WHERE notificacionid = $1
        `, [notificacionid]);
        
        res.status(200).json({ message: 'Notificación desactivada exitosamente' });
        
    } catch (err) {
        console.error('Error al desactivar notificación:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// ======================== POLÍTICAS DE PRECIOS ========================

// Obtener políticas de precio activas
const obtenerPoliticasPrecios = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT 
                p.*,
                u.nombres || ' ' || u.apellidos as creador_nombre
            FROM politica_precio p
            LEFT JOIN usuario u ON p.usuarioid_creador = u.usuarioid
            WHERE p.activo = true
            ORDER BY p.prioridad DESC, p.fecha_creacion DESC
        `);
        
        res.status(200).json(result.rows);
        
    } catch (err) {
        console.error('Error al obtener políticas de precio:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Crear nueva política de precio
const crearPoliticaPrecio = async (req, res) => {
    try {
        const {
            nombre,
            descripcion,
            tipo,
            categoria_aplicacion,
            condiciones_json,
            acciones_json,
            fecha_inicio,
            fecha_fin,
            prioridad = 1
        } = req.body;
        
        const usuarioid_creador = req.user.id;
        
        const result = await pool.query(`
            INSERT INTO politica_precio (
                nombre, descripcion, tipo, categoria_aplicacion,
                condiciones_json, acciones_json, fecha_inicio, fecha_fin,
                prioridad, usuarioid_creador
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            RETURNING *
        `, [
            nombre, descripcion, tipo, categoria_aplicacion,
            JSON.stringify(condiciones_json), JSON.stringify(acciones_json),
            fecha_inicio, fecha_fin, prioridad, usuarioid_creador
        ]);
        
        res.status(201).json({
            message: 'Política de precio creada exitosamente',
            politica: result.rows[0]
        });
        
    } catch (err) {
        console.error('Error al crear política de precio:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Actualizar política de precio
const actualizarPoliticaPrecio = async (req, res) => {
    try {
        const { politicaid } = req.params;
        const {
            nombre,
            descripcion,
            tipo,
            categoria_aplicacion,
            condiciones_json,
            acciones_json,
            fecha_inicio,
            fecha_fin,
            prioridad,
            activo
        } = req.body;
        
        const result = await pool.query(`
            UPDATE politica_precio SET
                nombre = $1,
                descripcion = $2,
                tipo = $3,
                categoria_aplicacion = $4,
                condiciones_json = $5,
                acciones_json = $6,
                fecha_inicio = $7,
                fecha_fin = $8,
                prioridad = $9,
                activo = $10,
                fecha_modificacion = CURRENT_TIMESTAMP
            WHERE politicaid = $11
            RETURNING *
        `, [
            nombre, descripcion, tipo, categoria_aplicacion,
            JSON.stringify(condiciones_json), JSON.stringify(acciones_json),
            fecha_inicio, fecha_fin, prioridad, activo, politicaid
        ]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Política no encontrada' });
        }
        
        res.status(200).json({
            message: 'Política de precio actualizada exitosamente',
            politica: result.rows[0]
        });
        
    } catch (err) {
        console.error('Error al actualizar política de precio:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Eliminar política de precio
const eliminarPoliticaPrecio = async (req, res) => {
    try {
        const { politicaid } = req.params;
        
        const result = await pool.query(`
            UPDATE politica_precio 
            SET activo = false, fecha_modificacion = CURRENT_TIMESTAMP
            WHERE politicaid = $1
            RETURNING *
        `, [politicaid]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Política no encontrada' });
        }
        
        res.status(200).json({ message: 'Política de precio eliminada exitosamente' });
        
    } catch (err) {
        console.error('Error al eliminar política de precio:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// ======================== AUDITORÍA ========================

// Obtener historial de cambios de configuración
const obtenerAuditoriaConfiguracion = async (req, res) => {
    try {
        let { desde, hasta, limite = '100' } = req.params;
        const { configuracion_clave, usuario } = req.query;
        
        // 🔧 NORMALIZAR PARÁMETROS: Convertir placeholders a null
        if (desde === '_' || desde === 'undefined' || !desde) desde = null;
        if (hasta === '_' || hasta === 'undefined' || !hasta) hasta = null;
        if (!limite || limite === '_') limite = '100';
        
        let query = `
            SELECT 
                a.*,
                c.nombre as configuracion_nombre,
                u.nombres || ' ' || u.apellidos as usuario_nombre
            FROM auditoria_configuracion a
            LEFT JOIN configuracion_sistema c ON a.configuracionid = c.configuracionid
            LEFT JOIN usuario u ON a.usuarioid = u.usuarioid
            WHERE 1=1
        `;
        
        const params = [];
        
        if (desde) {
            query += ` AND a.fecha_cambio >= $${params.length + 1}`;
            params.push(desde);
        }
        
        if (hasta) {
            query += ` AND a.fecha_cambio <= $${params.length + 1}`;
            params.push(hasta);
        }
        
        if (configuracion_clave) {
            query += ` AND a.clave = $${params.length + 1}`;
            params.push(configuracion_clave);
        }
        
        if (usuario) {
            query += ` AND a.usuarioid = $${params.length + 1}`;
            params.push(usuario);
        }
        
        query += ` ORDER BY a.fecha_cambio DESC LIMIT $${params.length + 1}`;
        params.push(parseInt(limite));
        
        const result = await pool.query(query, params);
        
        res.status(200).json(result.rows);
        
    } catch (err) {
        console.error('❌ Error al obtener auditoría:', err);
        res.status(500).json({ 
            error: 'Error en el servidor al obtener auditoría',
            detalle: err.message 
        });
    }
};

// Obtener estadísticas de auditoría
const obtenerEstadisticasAuditoria = async (req, res) => {
    try {
        const { periodo = 'ultimo_mes' } = req.params;
        
        let condicionFecha = '';
        switch (periodo) {
            case 'ultima_semana':
                condicionFecha = "fecha_cambio >= CURRENT_DATE - INTERVAL '7 days'";
                break;
            case 'ultimo_mes':
                condicionFecha = "fecha_cambio >= CURRENT_DATE - INTERVAL '30 days'";
                break;
            case 'ultimo_año':
                condicionFecha = "fecha_cambio >= CURRENT_DATE - INTERVAL '1 year'";
                break;
            default:
                condicionFecha = "fecha_cambio >= CURRENT_DATE - INTERVAL '30 days'";
        }
        
        // Estadísticas generales
        const statsGenerales = await pool.query(`
            SELECT 
                COUNT(*) as total_cambios,
                COUNT(DISTINCT usuarioid) as usuarios_activos,
                COUNT(DISTINCT clave) as configuraciones_modificadas,
                DATE_TRUNC('day', fecha_cambio) as fecha,
                COUNT(*) as cambios_por_dia
            FROM auditoria_configuracion 
            WHERE ${condicionFecha}
            GROUP BY DATE_TRUNC('day', fecha_cambio)
            ORDER BY fecha DESC
        `);
        
        // Top configuraciones más modificadas
        const topConfiguraciones = await pool.query(`
            SELECT 
                a.clave,
                c.nombre as configuracion_nombre,
                c.categoria,
                COUNT(*) as total_modificaciones
            FROM auditoria_configuracion a
            LEFT JOIN configuracion_sistema c ON a.clave = c.clave
            WHERE ${condicionFecha}
            GROUP BY a.clave, c.nombre, c.categoria
            ORDER BY total_modificaciones DESC
            LIMIT 10
        `);
        
        // Top usuarios más activos
        const topUsuarios = await pool.query(`
            SELECT 
                a.usuarioid,
                u.nombres || ' ' || u.apellidos as usuario_nombre,
                COUNT(*) as total_modificaciones
            FROM auditoria_configuracion a
            LEFT JOIN usuario u ON a.usuarioid = u.usuarioid
            WHERE ${condicionFecha} AND a.usuarioid IS NOT NULL
            GROUP BY a.usuarioid, u.nombres, u.apellidos
            ORDER BY total_modificaciones DESC
            LIMIT 10
        `);
        
        res.status(200).json({
            periodo,
            estadisticas_generales: statsGenerales.rows,
            top_configuraciones: topConfiguraciones.rows,
            top_usuarios: topUsuarios.rows
        });
        
    } catch (err) {
        console.error('Error al obtener estadísticas de auditoría:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// ======================== UTILIDADES ========================

// Validar configuraciones antes de guardar
// Validar configuraciones antes de guardar
const validarConfiguraciones = async (req, res) => {
    try {
        const { configuraciones } = req.body;
        
        if (!configuraciones || !Array.isArray(configuraciones)) {
            return res.status(400).json({ error: 'Datos inválidos - se requiere un array de configuraciones' });
        }
        
        const resultados = [];
        
        for (const config of configuraciones) {
            const { clave, valor } = config;
            
            if (!clave) {
                resultados.push({
                    clave: 'unknown',
                    valido: false,
                    mensaje: 'Clave de configuración requerida'
                });
                continue;
            }
            
            // Obtener información de la configuración
            const configInfo = await pool.query(
                'SELECT tipo, validacion_regex, requerido FROM configuracion_sistema WHERE clave = $1 AND estado = $2',
                [clave, 'Activo']
            );
            
            if (configInfo.rows.length === 0) {
                resultados.push({
                    clave,
                    valido: false,
                    mensaje: 'Configuración no encontrada en el sistema'
                });
                continue;
            }
            
            const { tipo, validacion_regex, requerido } = configInfo.rows[0];
            
            // Validar valor requerido
            if (requerido && (!valor || valor.toString().trim() === '')) {
                resultados.push({
                    clave,
                    valido: false,
                    mensaje: 'Este campo es requerido'
                });
                continue;
            }
            
            // Si el valor está vacío y no es requerido, es válido
            if (!valor || valor.toString().trim() === '') {
                resultados.push({
                    clave,
                    valido: true,
                    mensaje: 'Válido (valor vacío permitido)'
                });
                continue;
            }
            
            // Validaciones según tipo
            let validacion = { valido: true, mensaje: 'Válido' };
            const valorStr = valor.toString().trim();
            
            switch (tipo) {
                case 'number':
                    const numeroValor = parseFloat(valorStr);
                    if (isNaN(numeroValor)) {
                        validacion = { valido: false, mensaje: 'Debe ser un número válido' };
                    } else if (numeroValor < 0 && ['iva_porcentaje', 'stock_minimo_alerta', 'precio_envio_gratis'].includes(clave)) {
                        validacion = { valido: false, mensaje: 'No se permiten valores negativos' };
                    }
                    break;
                    
                case 'boolean':
                    if (!['true', 'false', true, false].includes(valor)) {
                        validacion = { valido: false, mensaje: 'Debe ser verdadero o falso' };
                    }
                    break;
                    
                case 'email':
                    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                    if (!emailRegex.test(valorStr)) {
                        validacion = { valido: false, mensaje: 'Debe ser un email válido (ejemplo@dominio.com)' };
                    }
                    break;
                    
                case 'url':
                    try {
                        if (valorStr && !valorStr.startsWith('http://') && !valorStr.startsWith('https://')) {
                            validacion = { valido: false, mensaje: 'URL debe comenzar con http:// o https://' };
                        } else if (valorStr) {
                            new URL(valorStr);
                        }
                    } catch (e) {
                        validacion = { valido: false, mensaje: 'Debe ser una URL válida (https://ejemplo.com)' };
                    }
                    break;
                    
                case 'json':
                    try {
                        if (valorStr) {
                            JSON.parse(valorStr);
                        }
                    } catch (e) {
                        validacion = { valido: false, mensaje: 'Debe ser un JSON válido. Ejemplo: {"clave": "valor"}' };
                    }
                    break;
                    
                case 'string':
                default:
                    // Validaciones específicas para strings
                    if (clave === 'moneda_principal' && valorStr.length !== 3) {
                        validacion = { valido: false, mensaje: 'Código de moneda debe tener 3 caracteres (USD, EUR, etc.)' };
                    } else if (clave === 'simbolo_moneda' && valorStr.length > 3) {
                        validacion = { valido: false, mensaje: 'Símbolo de moneda no debe exceder 3 caracteres' };
                    }
                    break;
            }
            
            // Validación con regex personalizada
            if (validacion.valido && validacion_regex && valorStr) {
                try {
                    if (!new RegExp(validacion_regex).test(valorStr)) {
                        validacion = { valido: false, mensaje: 'Formato no válido según las reglas definidas' };
                    }
                } catch (regexError) {
                    console.log(`⚠️ Error en regex para ${clave}:`, regexError);
                    // No fallar por error de regex, continuar
                }
            }
            
            resultados.push({
                clave,
                valido: validacion.valido,
                mensaje: validacion.mensaje
            });
        }
        
        res.status(200).json({ 
            message: 'Validación completada',
            resultados,
            total_validadas: resultados.length,
            validas: resultados.filter(r => r.valido).length,
            invalidas: resultados.filter(r => !r.valido).length
        });
        
    } catch (err) {
        console.error('❌ Error en validarConfiguraciones:', err);
        res.status(500).json({ 
            error: 'Error interno del servidor al validar configuraciones',
            detalle: err.message,
            stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
        });
    }
};

// Exportar configuraciones del sistema
const exportarConfiguraciones = async (req, res) => {
    try {
        const { formato = 'json', categoria } = req.params;
        
        let query = `
            SELECT 
                clave, valor, tipo, categoria, nombre, descripcion,
                requerido, fecha_modificacion
            FROM configuracion_sistema 
            WHERE estado = 'Activo'
        `;
        
        const params = [];
        if (categoria && categoria !== 'todas') {
            query += ` AND categoria = $1`;
            params.push(categoria);
        }
        
        query += ` ORDER BY categoria, orden_visualizacion`;
        
        const result = await pool.query(query, params);
        
        if (formato === 'csv') {
            const csv = require('csv-stringify');
            
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', 'attachment; filename="configuraciones.csv"');
            
            const columns = ['clave', 'valor', 'tipo', 'categoria', 'nombre', 'descripcion', 'requerido', 'fecha_modificacion'];
            
            csv(result.rows, { header: true, columns }, (err, output) => {
                if (err) {
                    console.error('Error al generar CSV:', err);
                    return res.status(500).json({ error: 'Error al generar CSV' });
                }
                res.send(output);
            });
        } else {
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Content-Disposition', 'attachment; filename="configuraciones.json"');
            res.status(200).json({
                fecha_exportacion: new Date(),
                total_configuraciones: result.rows.length,
                configuraciones: result.rows
            });
        }
        
    } catch (err) {
        console.error('Error al exportar configuraciones:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

module.exports = {
    // Configuraciones
    test_conexion,
    obtenerConfiguraciones,
    obtenerConfiguracionPorClave,
    actualizarConfiguraciones,
    obtenerCategorias,
    resetearConfiguracion,
    
    // Notificaciones
    crearNotificacion,
    listarNotificaciones,
    marcarNotificacionLeida,
    obtenerNotificacionesUsuario,
    desactivarNotificacion,
    
    // Políticas de Precios
    obtenerPoliticasPrecios,
    crearPoliticaPrecio,
    actualizarPoliticaPrecio,
    eliminarPoliticaPrecio,
    
    // Auditoría
    obtenerAuditoriaConfiguracion,
    obtenerEstadisticasAuditoria,
    
    // Utilidades
    validarConfiguraciones,
    exportarConfiguraciones
};