const pool = require('../db/pool');
const bcrypt = require('bcrypt-nodejs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false, // true para 465, false para otros puertos
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    },
    tls: {
        rejectUnauthorized: false
    }
});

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
        console.log(err);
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
        console.error('Error al obtener métricas generales:', error);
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
        console.error('Error al obtener gráfico de ventas:', error);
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
        console.error('Error al obtener productos más vendidos:', error);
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
        console.error('Error al obtener categorías más vendidas:', error);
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
        console.error('Error al obtener actividad reciente:', error);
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
        console.error('Error al obtener productos con stock bajo:', error);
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
        console.error('Error al obtener resumen de ventas de hoy:', error);
        res.status(500).json({ message: 'Error interno del servidor' });
    }
};

// Cambiar contraseña del usuario admin logueado
const cambiarPasswordAdmin = async (req, res) => {
    try {
        const { usuarioid } = req.user; // Del token JWT
        const { currentPassword, newPassword } = req.body;

        // Validaciones básicas
        if (!currentPassword || !newPassword) {
            return res.status(400).json({ 
                error: 'La contraseña actual y nueva son requeridas' 
            });
        }

        // Validar que la nueva contraseña sea segura
        const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
        if (!passwordRegex.test(newPassword)) {
            return res.status(400).json({
                error: 'La nueva contraseña debe tener al menos 8 caracteres, incluir mayúsculas, minúsculas, números y símbolos especiales (@$!%*?&)'
            });
        }

        const client = await pool.connect();

        // Verificar que el usuario existe y es admin
        const userQuery = `
            SELECT u.password, r.nombre as rol 
            FROM usuario u
            JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            JOIN rol r ON ru.rolid = r.rolid
            WHERE u.usuarioid = $1 AND r.nombre = 'Admin'
        `;
        const userResult = await client.query(userQuery, [usuarioid]);

        if (userResult.rows.length === 0) {
            client.release();
            return res.status(404).json({ error: 'Usuario administrador no encontrado' });
        }

        // Verificar contraseña actual
        const validPassword = bcrypt.compareSync(currentPassword, userResult.rows[0].password);
        if (!validPassword) {
            client.release();
            return res.status(400).json({ error: 'La contraseña actual es incorrecta' });
        }

        // Encriptar nueva contraseña
        const hashedPassword = bcrypt.hashSync(newPassword, bcrypt.genSaltSync(10));

        // Actualizar contraseña
        const updateQuery = `
            UPDATE usuario 
            SET password = $1, fecha_actualizacion = CURRENT_TIMESTAMP 
            WHERE usuarioid = $2
        `;
        await client.query(updateQuery, [hashedPassword, usuarioid]);

        client.release();

        res.status(200).json({ 
            message: 'Contraseña actualizada exitosamente' 
        });

    } catch (err) {
        console.error('Error al cambiar contraseña admin:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Solicitar restablecimiento de contraseña para admin
const solicitarRestablecimientoAdmin = async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ error: 'El email es requerido' });
        }

        const client = await pool.connect();

        // ✅ QUERY MEJORADO - Verificar usuarios admin
        const userQuery = `
            SELECT u.usuarioid, u.nombres, u.apellidos, u.email, r.nombre as rol 
            FROM usuario u
            JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            JOIN rol r ON ru.rolid = r.rolid
            WHERE LOWER(u.email) = LOWER($1) AND r.nombre = 'Admin' AND u.estado = 'Activo'
        `;
        const userResult = await client.query(userQuery, [email]);

        if (userResult.rows.length === 0) {
            client.release();
            
            // ✅ VERIFICAR SI EXISTE PERO NO ES ADMIN
            const checkUserQuery = `SELECT email FROM usuario WHERE LOWER(email) = LOWER($1)`;
            const checkResult = await pool.query(checkUserQuery, [email]);
            
            if (checkResult.rows.length > 0) {
                return res.status(403).json({ 
                    error: 'Este email existe pero no pertenece a una cuenta de administrador' 
                });
            }
            
            return res.status(404).json({ 
                error: 'No se encontró una cuenta de administrador con este email' 
            });
        }

        const usuario = userResult.rows[0];

        // Generar token
        const token = jwt.sign({ 
            email: email, 
            usuarioid: usuario.usuarioid,
            tipo: 'admin_password_reset'
        }, process.env.JWT_SECRET, { expiresIn: '1h' });


        // ✅ URL CORRECTA PARA ADMIN (puerto 4300)
        const resetLink = `${process.env.ADMIN_FRONTEND_URL || 'http://localhost:4300'}/restablecer-password?token=${token}`;

        // Email configurado
        const mailOptions = {
            from: `"MindFest Admin" <${process.env.EMAIL_USER}>`,
            to: email,
            subject: '🔐 Restablecimiento de Contraseña - Panel Admin',
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                    <div style="background: #007bff; color: white; padding: 20px; text-align: center; border-radius: 10px 10px 0 0;">
                        <h1 style="margin: 0;">🛡️ MindFest Admin</h1>
                        <p style="margin: 5px 0 0 0;">Panel Administrativo</p>
                    </div>
                    
                    <div style="background: #f8f9fa; padding: 30px; border-radius: 0 0 10px 10px;">
                        <h2 style="color: #333;">Hola ${usuario.nombres} ${usuario.apellidos}</h2>
                        <p style="color: #555; line-height: 1.6;">
                            Has solicitado restablecer tu contraseña del panel administrativo.
                        </p>
                        <p style="color: #555;"><strong>Este enlace es válido por 1 hora únicamente.</strong></p>
                        
                        <div style="text-align: center; margin: 30px 0;">
                            <a href="${resetLink}" 
                               style="display: inline-block; padding: 15px 30px; background: #007bff;
                                      color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">
                                🔑 Restablecer Contraseña Admin
                            </a>
                        </div>
                        
                        <div style="background: #fff3cd; padding: 15px; margin: 20px 0; border-radius: 5px; border-left: 4px solid #ffc107;">
                            <h4 style="color: #856404; margin: 0 0 10px 0;">⚠️ Información importante:</h4>
                            <ul style="color: #856404; margin: 0; padding-left: 20px;">
                                <li>Este enlace expira en 1 hora</li>
                                <li>Solo funciona para cuentas de administrador</li>
                                <li>Si no solicitaste este cambio, ignora este email</li>
                            </ul>
                        </div>
                        
                        <p style="text-align: center; color: #6c757d; font-size: 12px; margin-top: 20px;">
                            Este es un email automático, no responder.<br>
                            © ${new Date().getFullYear()} MindFest. Todos los derechos reservados.
                        </p>
                    </div>
                </div>
            `
        };

        await transporter.sendMail(mailOptions);

        client.release();

        res.status(200).json({ 
            message: 'Se ha enviado un enlace de restablecimiento a tu email de administrador. Revisa tu bandeja de entrada.',
            info: 'El enlace expira en 1 hora.'
        });

    } catch (error) {
        console.error('❌ Error completo en solicitarRestablecimientoAdmin:', error);
        
        let errorMessage = 'Error al enviar el email. Inténtalo nuevamente.';
        
        if (error.code === 'EAUTH') {
            errorMessage = 'Error de autenticación del email. Contacta al administrador del sistema.';
        } else if (error.code === 'ECONNECTION') {
            errorMessage = 'Error de conexión con el servidor de email.';
        } else if (error.message && error.message.includes('Invalid login')) {
            errorMessage = 'Credenciales de email inválidas.';
        }

        res.status(500).json({ 
            error: errorMessage,
            debug: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
};

// Restablecer contraseña con token para admin
const restablecerPasswordAdmin = async (req, res) => {
    try {
        const { token, newPassword } = req.body;

        if (!token || !newPassword) {
            return res.status(400).json({ 
                error: 'Token y nueva contraseña son requeridos' 
            });
        }

        // Validar que la nueva contraseña sea segura
        const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
        if (!passwordRegex.test(newPassword)) {
            return res.status(400).json({
                error: 'La contraseña debe tener al menos 8 caracteres, incluir mayúsculas, minúsculas, números y símbolos especiales (@$!%*?&)'
            });
        }

        // Verificar y decodificar token
        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (tokenError) {
            if (tokenError.name === 'TokenExpiredError') {
                return res.status(401).json({ 
                    error: 'El enlace ha expirado. Solicita uno nuevo.' 
                });
            }
            return res.status(401).json({ 
                error: 'El enlace no es válido.' 
            });
        }

        // Verificar que el token es para admin
        if (decoded.tipo !== 'admin_password_reset') {
            return res.status(401).json({ 
                error: 'Token no válido para administradores' 
            });
        }

        const client = await pool.connect();

        // Verificar que el usuario admin existe y está activo
        const userQuery = `
            SELECT u.usuarioid, u.nombres, u.apellidos, r.nombre as rol 
            FROM usuario u
            JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            JOIN rol r ON ru.rolid = r.rolid
            WHERE u.email = $1 AND u.usuarioid = $2 AND r.nombre = 'Admin' AND u.estado = 'Activo'
        `;
        const userResult = await client.query(userQuery, [decoded.email, decoded.usuarioid]);

        if (userResult.rows.length === 0) {
            client.release();
            return res.status(404).json({ 
                error: 'Usuario administrador no encontrado o inactivo' 
            });
        }

        // Encriptar nueva contraseña
        const hashedPassword = bcrypt.hashSync(newPassword, bcrypt.genSaltSync(10));

        // Actualizar contraseña
        const updateQuery = `
            UPDATE usuario 
            SET password = $1, fecha_actualizacion = CURRENT_TIMESTAMP 
            WHERE usuarioid = $2
        `;
        await client.query(updateQuery, [hashedPassword, decoded.usuarioid]);

        client.release();

        res.status(200).json({ 
            message: 'Contraseña restablecida exitosamente. Ya puedes iniciar sesión con tu nueva contraseña.' 
        });

    } catch (error) {
        console.error('Error al restablecer contraseña admin:', error);
        res.status(500).json({ 
            error: 'Error al restablecer la contraseña' 
        });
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
    obtener_resumen_ventas_hoy,
    cambiarPasswordAdmin,
    solicitarRestablecimientoAdmin,
    restablecerPasswordAdmin
};
