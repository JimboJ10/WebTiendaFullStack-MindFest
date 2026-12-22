const fs = require('fs');
const ejs = require('ejs');
const nodemailer = require('nodemailer');
const smtpTransport = require('nodemailer-smtp-transport');
const pool = require('../db/pool');


const ObtenerVentas = async (req, res) => {
    try {
        const desde = req.params['desde'] === 'null' || !req.params['desde'] ? null : req.params['desde'];
        const hasta = req.params['hasta'] === 'null' || !req.params['hasta'] ? null : req.params['hasta'];

        let query = `
            SELECT 
                v.ventaid, v.nventa, v.subtotal, v.enviotitulo, 
                v.fecha, v.nota_estado,
                ev.nombre as estado,
                u.nombres, u.apellidos
            FROM venta v
            INNER JOIN usuario u ON v.usuarioid = u.usuarioid
            INNER JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            INNER JOIN rol r ON ru.rolid = r.rolid
            INNER JOIN estado_venta ev ON v.estadoid = ev.estadoid
            WHERE r.nombre = 'Cliente'
        `;

        const params = [];
        if (desde) {
            query += ` AND v.fecha >= $${params.length + 1}`;
            params.push(desde);
        }
        if (hasta) {
            query += ` AND v.fecha <= $${params.length + 1}`;
            params.push(hasta);
        }

        query += ` ORDER BY v.fecha DESC`;

        const ventas = await pool.query(query, params);
        res.status(200).json(ventas.rows);
    } catch (err) {
        console.error('Error al obtener ventas:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const enviarCorreoCompraCliente = async (req, res) => {
    const { ventaid } = req.params;

    try {


        // Obtener los detalles de la venta CON DATOS DE PROMOCIÓN
        const ventaQuery = `
            SELECT 
                v.ventaid, 
                v.fecha, 
                v.subtotal, 
                v.envioprecio,
                v.enviotitulo,
                u.nombres, 
                u.apellidos, 
                u.email,
                -- 🎯 Datos de promoción
                COALESCE(v.descuento_total, pu.monto_descuento, 0) as descuento_promocion,
                p.codigo as codigo_promocion,
                p.nombre as nombre_promocion,
                p.tipo_descuento
            FROM venta v
            JOIN usuario u ON v.usuarioid = u.usuarioid
            LEFT JOIN promocion_uso pu ON v.ventaid = pu.ventaid
            LEFT JOIN promocion p ON pu.promocionid = p.promocionid
            WHERE v.ventaid = $1
        `;
        const ventaResult = await pool.query(ventaQuery, [ventaid]);

        if (ventaResult.rows.length === 0) {
            return res.status(404).json({ error: 'Venta no encontrada' });
        }

        const venta = ventaResult.rows[0];

        // Verificar que el email existe
        if (!venta.email) {
            return res.status(400).json({ error: 'No se encontró el email del cliente' });
        }

        // Obtener los detalles de los productos
        const detallesQuery = `
            SELECT 
                p.titulo, 
                dv.cantidad, 
                dv.subtotal / NULLIF(dv.cantidad,0) AS precio,
                dv.subtotal as subtotal_detalle
            FROM detalleventa dv
            JOIN producto p ON dv.productoid = p.productoid
            WHERE dv.ventaid = $1
            ORDER BY dv.detalleventaid
        `;
        const detallesResult = await pool.query(detallesQuery, [ventaid]);

        // Calcular totales para el email
        const subtotalProductos = detallesResult.rows.reduce((sum, item) => 
            sum + parseFloat(item.subtotal_detalle), 0
        );
        
        const descuentoPromocion = parseFloat(venta.descuento_promocion) || 0;
        const envio = parseFloat(venta.envioprecio) || 0;
        const totalFinal = parseFloat(venta.subtotal);

        // Preparar datos para la plantilla
        venta.detalles = detallesResult.rows.map(item => ({
            ...item,
            precio: parseFloat(item.precio),
            subtotal_detalle: parseFloat(item.subtotal_detalle)
        }));
        
        // Agregar campos calculados
        venta.subtotal_productos = subtotalProductos;
        venta.descuento_promocion = descuentoPromocion;
        venta.envioprecio = envio;
        venta.total_final = totalFinal;
        venta.tiene_promocion = descuentoPromocion > 0;

        // Configurar el transporte
        const transporter = nodemailer.createTransport({
            host: 'smtp.gmail.com',
            port: 587,
            secure: false, // true para 465, false para otros puertos
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASS
            },
            tls: {
                rejectUnauthorized: true
            }
        });

        // Verificar la conexión del transporte
        await transporter.verify();

        // Leer la plantilla HTML
        const template = await fs.promises.readFile(process.cwd() + '/mail.html', 'utf-8');
        const renderedHtml = ejs.render(template, { venta });

        // Enviar el correo
        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: venta.email,
            subject: `Confirmación de Compra #${ventaid}${venta.tiene_promocion ? ' - ¡Con descuento especial!' : ''}`,
            html: renderedHtml
        };

        await transporter.sendMail(mailOptions);
        
        res.status(200).json({ 
            message: 'Correo enviado con éxito',
            destinatario: venta.email,
            venta: ventaid,
            incluye_promocion: venta.tiene_promocion
        });

    } catch (err) {
        console.error('❌ Error en enviarCorreoCompraCliente:');
        res.status(500).json({ 
            error: 'Error al enviar el correo'
        });
    }
};

const obtenerEstadosVenta = async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM estado_venta ORDER BY estadoid');
        res.status(200).json(result.rows);
    } catch (err) {
        console.error('Error en nventaController');
        res.status(500).json({ error: 'Error al obtener estados de venta' });
    }
};

module.exports = { ObtenerVentas, enviarCorreoCompraCliente, obtenerEstadosVenta };
