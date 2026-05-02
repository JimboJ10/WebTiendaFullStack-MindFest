const fs = require('fs');
const ejs = require('ejs');
const nodemailer = require('nodemailer');
const smtpTransport = require('nodemailer-smtp-transport');
const pool = require('../db/pool');
const { crearAsientoVenta } = require('./financieroController');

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
        console.error('Error al obtener ventas:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const registrarVenta = async (req, res) => {
    const { 
        usuarioid, 
        carrito_arr, 
        direccionid, 
        transaccion, 
        cupon, 
        nota, 
        precio_envio, 
        envio_titulo,
        promocion_aplicada, // NUEVO: datos de la promoción aplicada
        descuento_promocion // NUEVO: monto del descuento
    } = req.body;

    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Obtener el estadoid de "Procesando"
        const estadoResult = await client.query(
            'SELECT estadoid FROM estado_venta WHERE nombre = $1',
            ['Procesando']
        );

        if (estadoResult.rows.length === 0) {
            return res.status(400).json({ error: 'Estado de venta no encontrado' });
        }

        const estadoid = estadoResult.rows[0].estadoid;

        // Calcular el subtotal del carrito
        let subtotal = carrito_arr.reduce((acc, item) => acc + item.precio * item.cantidad, 0);
        
        // Aplicar descuento de promoción si existe
        let descuento_aplicado = 0;
        if (promocion_aplicada && descuento_promocion > 0) {
            descuento_aplicado = parseFloat(descuento_promocion);
        }

        // Calcular total final
        let total_pagar = subtotal - descuento_aplicado + parseFloat(precio_envio);

        // Registrar la venta con el descuento aplicado
        const ventaResult = await client.query(
            `INSERT INTO venta (
                usuarioid, nventa, subtotal, enviotitulo, 
                envioprecio, estadoid, transaccion, 
                cupon, nota, direccionid, fecha
            ) 
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP) 
            RETURNING ventaid`,
            [
                usuarioid,
                `NVENTA-${Date.now()}`,
                total_pagar, // Total ya con descuento aplicado
                envio_titulo,
                precio_envio,
                estadoid,
                transaccion,
                cupon || (promocion_aplicada ? promocion_aplicada.codigo : null), // Guardar código de promoción en cupon si no hay cupon
                nota,
                direccionid
            ]
        );

        const ventaid = ventaResult.rows[0].ventaid;

        // Registrar detalles de venta y actualizar stock
        for (const item of carrito_arr) {
            await client.query(
                `INSERT INTO detalleventa (ventaid, usuarioid, productoid, cantidad, subtotal) 
                VALUES ($1, $2, $3, $4, $5)`,
                [ventaid, usuarioid, item.productoid, item.cantidad, item.precio * item.cantidad]
            );

            await client.query(
                `UPDATE producto 
                SET stock = stock - $1, 
                    nventas = nventas + 1 
                WHERE productoid = $2`,
                [item.cantidad, item.productoid]
            );
        }

        // NUEVO: Si hay promoción aplicada, registrar su uso
        if (promocion_aplicada && descuento_promocion > 0) {
            try {
                // Registrar el uso de la promoción en la tabla promocion_uso
                await client.query(
                    `INSERT INTO promocion_uso (promocionid, usuarioid, ventaid, monto_descuento, fecha_uso)
                     VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)`,
                    [promocion_aplicada.promocionid, usuarioid, ventaid, descuento_promocion]
                );

                // Incrementar el contador de usos en la tabla promocion
                await client.query(
                    `UPDATE promocion 
                     SET usos_actuales = usos_actuales + 1 
                     WHERE promocionid = $1`,
                    [promocion_aplicada.promocionid]
                );
                
            } catch (promocionError) {
                console.error('Error al registrar uso de promoción:', promocionError);
                // No fallar la venta por error en promoción, pero hacer rollback si es crítico
                throw promocionError; // O comentar esta línea si prefieres que continúe sin fallar
            }
        }

        // Limpiar carrito
        await client.query(
            `DELETE FROM carrito WHERE usuarioid = $1`, 
            [usuarioid]
        );

        await client.query('COMMIT');

        // Emitir evento de nueva venta via Socket.IO
        const io = req.app.get('io'); // Obtener la instancia de Socket.IO
        if (io) {
            io.emit('nueva-venta', {
                ventaid,
                usuarioid,
                total_pagar,
                fecha: new Date(),
                estado: 'Procesando',
                cliente: `${ventaResult.rows[0]?.cliente_nombres || ''} ${ventaResult.rows[0]?.cliente_apellidos || ''}`.trim()
            });
        }

        // Crear asiento contable (movimiento de caja) DESPUÉS del commit
        try {
            await crearAsientoVenta(ventaid);
        } catch (asientoError) {
            console.error('Error al crear movimiento de caja para venta:', asientoError);
            // No fallar la venta por error en contabilidad
        }

        res.status(200).json({ 
            message: 'Venta registrada con éxito', 
            ventaid, 
            total_pagar,
            subtotal_original: subtotal,
            descuento_aplicado: descuento_aplicado,
            precio_envio: parseFloat(precio_envio),
            promocion_aplicada: promocion_aplicada ? {
                codigo: promocion_aplicada.codigo,
                nombre: promocion_aplicada.nombre,
                descuento: descuento_promocion,
                tipo: promocion_aplicada.tipo_descuento
            } : null
        });

    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error al registrar venta:', err);
        res.status(500).json({ 
            error: 'Error en el servidor',
            details: err.message 
        });
    } finally {
        client.release();
    }
};

const enviarCorreoCompraCliente = async (req, res) => {
    const { ventaid } = req.params;

    try {
        const client = await pool.connect();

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
                COALESCE(pu.monto_descuento, 0) as descuento_promocion,
                p.codigo as codigo_promocion,
                p.nombre as nombre_promocion,
                p.tipo_descuento
            FROM venta v
            JOIN usuario u ON v.usuarioid = u.usuarioid
            LEFT JOIN promocion_uso pu ON v.ventaid = pu.ventaid
            LEFT JOIN promocion p ON pu.promocionid = p.promocionid
            WHERE v.ventaid = $1
        `;
        const ventaResult = await client.query(ventaQuery, [ventaid]);

        if (ventaResult.rows.length === 0) {
            client.release();
            return res.status(404).json({ error: 'Venta no encontrada' });
        }

        const venta = ventaResult.rows[0];

        // Verificar que el email existe
        if (!venta.email) {
            client.release();
            return res.status(400).json({ error: 'No se encontró el email del cliente' });
        }

        // Obtener los detalles de los productos
        const detallesQuery = `
            SELECT 
                p.titulo, 
                dv.cantidad, 
                p.precio::numeric,
                dv.subtotal as subtotal_detalle
            FROM detalleventa dv
            JOIN producto p ON dv.productoid = p.productoid
            WHERE dv.ventaid = $1
            ORDER BY dv.detalleventaid
        `;
        const detallesResult = await client.query(detallesQuery, [ventaid]);
        client.release();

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
                rejectUnauthorized: false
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
        console.error('❌ Error en enviarCorreoCompraCliente:', err);
        res.status(500).json({ 
            error: 'Error al enviar el correo',
            details: process.env.NODE_ENV === 'development' ? err.message : undefined
        });
    }
};

const obtenerEstadosVenta = async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM estado_venta ORDER BY estadoid');
        res.status(200).json(result.rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Error al obtener estados de venta' });
    }
};

const restaurarStockVentaCancelada = async (ventaid) => {
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');
        
        // Obtener detalles de la venta
        const detallesVenta = await client.query(`
            SELECT dv.productoid, dv.cantidad, p.titulo, p.stock
            FROM detalleventa dv
            JOIN producto p ON dv.productoid = p.productoid
            WHERE dv.ventaid = $1
        `, [ventaid]);
        
        // Restaurar stock para cada producto
        for (const detalle of detallesVenta.rows) {
            const stockAnterior = detalle.stock;
            const cantidadARestaurar = detalle.cantidad;
            
            // Actualizar stock del producto
            await client.query(`
                UPDATE producto 
                SET stock = stock + $1,
                    nventas = GREATEST(nventas - 1, 0)
                WHERE productoid = $2
            `, [cantidadARestaurar, detalle.productoid]);
            
            // // Registrar movimiento de inventario
            // await client.query(`
            //     INSERT INTO movimiento_inventario (
            //         productoid, tipo_movimiento, cantidad, stock_anterior, 
            //         stock_nuevo, referencia_id, referencia_tipo, motivo, usuarioid
            //     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            // `, [
            //     detalle.productoid,
            //     'cancelacion',
            //     cantidadARestaurar, // Positivo = entrada
            //     stockAnterior,
            //     stockAnterior + cantidadARestaurar,
            //     ventaid,
            //     'venta',
            //     `Cancelación de venta - Producto: ${detalle.titulo}`,
            //     null // O el ID del usuario que cancela
            // ]);
            
        }
        
        await client.query('COMMIT');
        
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('❌ Error al restaurar stock:', error);
        throw error;
    } finally {
        client.release();
    }
};

const actualizarEstadoVenta = async (req, res) => {
    const { ventaid } = req.params;
    const { estadoid, nota_estado } = req.body;

    try {
        // Obtener el estado anterior y nuevo
        const ventaActual = await pool.query(
            'SELECT estadoid FROM venta WHERE ventaid = $1', 
            [ventaid]
        );
        
        const nuevoEstado = await pool.query(
            'SELECT nombre FROM estado_venta WHERE estadoid = $1', 
            [estadoid]
        );
        
        // Actualizar estado
        await pool.query(
            'UPDATE venta SET estadoid = $1, nota_estado = $2 WHERE ventaid = $3',
            [estadoid, nota_estado, ventaid]
        );
        
        // 🔄 SI EL NUEVO ESTADO ES "Cancelado", RESTAURAR STOCK
        if (nuevoEstado.rows[0]?.nombre === 'Cancelado') {
            await restaurarStockVentaCancelada(ventaid);
        }
        
        res.status(200).json({ 
            message: 'Estado actualizado exitosamente',
            stock_restaurado: nuevoEstado.rows[0]?.nombre === 'Cancelado'
        });
        
    } catch (err) {
        console.error('Error al actualizar estado:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};



module.exports = {
    registrarVenta,
    ObtenerVentas,
    enviarCorreoCompraCliente,
    obtenerEstadosVenta,
    actualizarEstadoVenta,
    restaurarStockVentaCancelada
};
