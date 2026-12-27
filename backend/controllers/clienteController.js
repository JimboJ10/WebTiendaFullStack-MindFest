const pool = require('../db/pool');
const passwords = require('../services/passwords');

const listarClientes = async (req, res) => {
    try {
        let tipo = req.params['tipo'];
        let filtro = req.params['filtro'] || '';

        const client = await pool.connect();

        // Cambiar vista_clientes por query directo con JOINS
        let query = `
            SELECT 
                u.usuarioid,
                u.dni,
                u.nombres,
                u.apellidos,
                u.email,
                u.pais,
                u.telefono,
                u."fNacimiento",
                u.genero,
                u.fecha_creacion,
                u.fecha_actualizacion,
                u.estado,
                u.tipo_usuario,
                r.nombre as rol_nombre
            FROM usuario u
            LEFT JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            LEFT JOIN rol r ON ru.rolid = r.rolid
            WHERE (r.nombre = 'Cliente' OR r.nombre IS NULL)
        `;

        const params = [];
        if (tipo && filtro && tipo !== 'null' && filtro !== 'null') {
            if (tipo === 'apellidos') {
                query += ' AND u.apellidos ILIKE $1';
                params.push('%' + filtro + '%');
            } else if (tipo === 'correo') {
                query += ' AND u.email ILIKE $1';
                params.push('%' + filtro + '%');
            }
        }

        query += ` ORDER BY u.fecha_creacion DESC`;

        const result = await client.query(query, params);
        client.release();

        res.json(result.rows);
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const registrarCliente = async (req, res) => {
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');
        
        const {
            dni, nombres, apellidos, email, pais,
            telefono, fNacimiento, genero
        } = req.body;

        // Verificar si el email ya existe
        const emailExiste = await client.query(
            'SELECT usuarioid FROM usuario WHERE email = $1',
            [email]
        );

        if (emailExiste.rows.length > 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'El email ya está registrado' });
        }

        // Crear usuario
        const usuarioResult = await client.query(`
            INSERT INTO usuario (dni, nombres, apellidos, email, pais, telefono, "fNacimiento", genero, tipo_usuario)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Cliente')
            RETURNING usuarioid
        `, [dni, nombres, apellidos, email, pais, telefono, fNacimiento, genero]);

        const usuarioid = usuarioResult.rows[0].usuarioid;

        // Asignar rol de Cliente (rolid = 1)
        await client.query(`
            INSERT INTO rol_usuario (usuarioid, rolid)
            VALUES ($1, 1)
        `, [usuarioid]);

        await client.query('COMMIT');

        res.status(200).json({ 
            message: 'Cliente registrado con éxito', 
            usuarioid: usuarioid 
        });
    } catch (err) {
        await client.query('ROLLBACK');

        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

const obtenerCliente = async (req, res) => {
    try {
        const { id } = req.params;

        const client = await pool.connect();
        
        const query = `
            SELECT 
                u.usuarioid, u.nombres, u.apellidos, u.email, u.telefono, u.pais, u.dni, u.genero, u."fNacimiento", u.estado,
                r.nombre as rol_nombre
            FROM usuario u
            LEFT JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            LEFT JOIN rol r ON ru.rolid = r.rolid
            WHERE u.usuarioid = $1
        `;
        const values = [id];

        const result = await client.query(query, values);
        client.release();

        if (result.rows.length > 0) {
            const cliente = result.rows[0];
            if (cliente.fNacimiento) {
                cliente.fNacimiento = cliente.fNacimiento.toISOString().substring(0, 10);
            }
            res.status(200).json(cliente);
        } else {
            res.status(404).json({ error: 'Cliente no encontrado' });
        }
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const actualizarCliente = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            dni, nombres, apellidos, email, pais,
            telefono, fNacimiento, genero
        } = req.body;

        if (typeof email !== 'string' || !email.trim()) return res.status(400).json({ error: 'Correo inválido' });
        const duplicate = await pool.query('SELECT 1 FROM usuario WHERE lower(email)=lower($1) AND usuarioid<>$2', [email.trim(), id]);
        if (duplicate.rowCount) return res.status(409).json({ error: 'No se pudo actualizar el perfil' });
        const query = `
            UPDATE usuario 
            SET dni = $2, nombres = $3, apellidos = $4, email = $5, 
                pais = $6, telefono = $7, "fNacimiento" = $8, genero = $9,
                fecha_actualizacion = CURRENT_TIMESTAMP
            WHERE usuarioid = $1
        `;
        const values = [id, dni, nombres, apellidos, email.trim(), pais, telefono, fNacimiento, genero];
        await pool.query(query, values);
        if (req.user.rol === 'Cliente' && req.user.email !== email.trim()) {
            const { account, revokeUser, version, save } = require('../middlewares/session');
            const updated = await account('id', req.user.id, req.audience);
            await revokeUser(req.user.id, req.sessionState);
            if (updated) req.sessionState.version = version(updated);
            await save(req.sessionState);
        }

        res.status(200).json({ message: 'Cliente actualizado con éxito' });
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const eliminarCliente = async (req, res) => {
    try {
        const { id } = req.params;

        const client = await pool.connect();
        
        // Cambiar estado en lugar de eliminar físicamente
        const query = `
            UPDATE usuario 
            SET estado = 'Inactivo', fecha_actualizacion = CURRENT_TIMESTAMP
            WHERE usuarioid = $1
        `;
        const values = [id];

        await client.query(query, values);
        client.release();

        res.status(200).json({ message: 'Cliente eliminado con éxito' });
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// ... resto de métodos sin cambios ...
const obtenerClienteConRol = async (req, res) => {
    try {
        const { id } = req.params;

        const client = await pool.connect();
        const query = `
            SELECT u.usuarioid, u.email, u.nombres, u.apellidos, u.telefono, u.genero, u."fNacimiento", u.pais, u.dni, r.nombre as rol
            FROM usuario u 
            JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid 
            JOIN rol r ON ru.rolid = r.rolid 
            WHERE u.usuarioid = $1 AND r.nombre = 'Cliente'
        `;
        const values = [id];

        const result = await client.query(query, values);
        client.release();

        if (result.rows.length > 0) {
            const cliente = result.rows[0];
            if (cliente.fNacimiento) {
                cliente.fNacimiento = cliente.fNacimiento.toISOString().substring(0, 10);
            }
            res.status(200).json(cliente);
        } else {
            res.status(404).json({ error: 'Cliente no encontrado' });
        }
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const cambiarPassword = async (req, res) => {
    try {
        const { id } = req.params;
        const { currentPassword, newPassword } = req.body;
        if (typeof currentPassword !== 'string' || !passwords.valid(newPassword)) {
            return res.status(400).json({ error: passwords.message });
        }

        // Verificar contraseña actual
        const userQuery = 'SELECT password FROM usuario WHERE usuarioid = $1';
        const userResult = await pool.query(userQuery, [id]);

        if (userResult.rows.length === 0) {
            return res.status(404).json({ error: 'Usuario no encontrado' });
        }

        const validPassword = await passwords.verify(currentPassword, userResult.rows[0].password);
        if (!validPassword) {
            return res.status(400).json({ error: 'Contraseña actual incorrecta' });
        }

        // Actualizar contraseña
        const hashedPassword = await passwords.hash(newPassword);
        const updateQuery = 'UPDATE usuario SET password = $1 WHERE usuarioid = $2 AND password = $3';
        const changed = await pool.query(updateQuery, [hashedPassword,id,userResult.rows[0].password]);
        if (!changed.rowCount) return res.status(409).json({ error: 'Vuelve a iniciar sesión' });
        await require('../middlewares/session').revokeUser(req.user.id);
        require('../services/securityNotice')(req.user,'Se cambió tu contraseña','password_changed');

        res.status(200).json({ message: 'Contraseña actualizada con éxito' });
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// -----------------------Ordenes--------------------------------------
const obtenerOrdenesCliente = async (req, res) => {
    const client = await pool.connect(); 

    try {
        const { id } = req.params; 

        const query = `
            SELECT *
            FROM venta
            WHERE usuarioid = $1
            ORDER BY ventaid DESC
        `;
        const values = [id];

        const result = await client.query(query, values);

        res.status(200).json(result.rows);
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

const obtenerDetallesCliente = async (req, res) => {
    const client = await pool.connect();

    try {
        const { ventaid } = req.params;

        const query = `
            SELECT 
                v.ventaid,
                v.nventa,
                v.subtotal,
                v.enviotitulo,
                v.envioprecio,
                ev.nombre as estado,
                v.fecha,
                v.transaccion,
                v.cupon,
                v.nota,
                v.direccionid,
                v.usuarioid,
                u.nombres AS usuario_nombres,
                u.apellidos AS usuario_apellidos,
                u.email,
                d.destinatario,
                d.codigopostal,
                d.direcciontexto,
                d.pais,
                d.provincia,
                d.ciudad,
                d.telefono,
                -- 🎯 DATOS DE PROMOCIÓN
                COALESCE(v.descuento_total, pu.monto_descuento, 0) as descuento_promocion,
                p_promo.codigo as codigo_promocion,
                p_promo.nombre as nombre_promocion,
                p_promo.tipo_descuento,
                -- Datos del producto
                p.productoid,
                p.titulo,
                dv.subtotal / NULLIF(dv.cantidad,0) AS precio,
                p.stock,
                p.descripcion,
                p.contenido,
                p.nventas,
                p.portada,
                c.nombrecategoria,
                dv.cantidad,
                dv.subtotal AS subtotal_detalle,
                dv.detalleventaid,
                -- 🔧 CORREGIR: Verificar reseña sin usar req.user
                COALESCE(r.resenaEmitida, false) AS resenaEmitida
            FROM venta v
            JOIN direccion d ON v.direccionid = d.direccionid
            JOIN usuario u ON v.usuarioid = u.usuarioid
            JOIN estado_venta ev ON v.estadoid = ev.estadoid
            LEFT JOIN detalleventa dv ON v.ventaid = dv.ventaid
            LEFT JOIN producto p ON dv.productoid = p.productoid
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            -- 🎯 JOIN para datos de promoción
            LEFT JOIN promocion_uso pu ON v.ventaid = pu.ventaid
            LEFT JOIN promocion p_promo ON pu.promocionid = p_promo.promocionid
            -- 🔧 CORREGIR: Join de reseñas sin usar parámetro problemático
            LEFT JOIN (
                SELECT 
                    productoid, 
                    usuarioid, 
                    true AS resenaEmitida
                FROM resena
            ) r ON p.productoid = r.productoid AND v.usuarioid = r.usuarioid
            WHERE v.ventaid = $1
            ORDER BY COALESCE(dv.detalleventaid, 0);
        `;
        
        // 🔧 CORREGIR: Solo usar ventaid como parámetro
        const values = [ventaid];

        const result = await client.query(query, values);

        if (result.rows.length > 0) {
            // 🎯 Procesar datos para calcular totales correctos
            const venta = result.rows[0];
            
            // Filtrar solo las filas que tienen productos (detalleventa)
            const productosVenta = result.rows.filter(row => row.productoid);
            
            // Calcular subtotal de productos
            const subtotalProductos = productosVenta.reduce((sum, item) => 
                sum + parseFloat(item.subtotal_detalle || 0), 0
            );
            
            // Obtener datos de promoción
            const descuentoPromocion = parseFloat(venta.descuento_promocion) || 0;
            const envio = parseFloat(venta.envioprecio) || 0;
            const totalFinal = parseFloat(venta.subtotal);
            
            // Agregar campos calculados a cada fila
            const datosCompletos = result.rows.map(item => ({
                ...item,
                subtotal_productos: subtotalProductos,
                descuento_promocion: descuentoPromocion,
                total_final: totalFinal,
                tiene_promocion: descuentoPromocion > 0,
                // Formatear números
                precio: parseFloat(item.precio || 0),
                subtotal_detalle: parseFloat(item.subtotal_detalle || 0),
                envioprecio: envio
            }));
            
            res.status(200).json(datosCompletos);
        } else {
            res.status(404).json({ error: 'No se encontraron detalles para esta venta' });
        }
    } catch (err) {
        console.error('❌ Error al obtener los detalles de la venta:');
        console.error('Detalles del error:');
        res.status(500).json({ 
            error: 'Error en el servidor'
        });
    } finally {
        client.release();
    }
};

//------------------------Direccion-------------------------------------------------------------

const listarDirecciones = async (req, res) => {
    try {
        const { filtro_apellidos } = req.query;
        const client = await pool.connect();

        let query = `
            SELECT d.*, u.nombres, u.apellidos 
            FROM direccion d 
            JOIN usuario u ON d.usuarioid = u.usuarioid
        `;

        if (filtro_apellidos) {
            query += ' WHERE u.apellidos ILIKE $1';
        }

        query += ' ORDER BY d.principal DESC';

        const result = await client.query(query, filtro_apellidos ? ['%' + filtro_apellidos + '%'] : []);
        client.release();

        if (result.rows.length > 0) {
            res.status(200).json(result.rows);
        } else {
            res.status(404).json({ error: 'No se encontraron direcciones para los clientes' });
        }
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const registroDireccionCliente = async (req, res) => {
    const client = await pool.connect(); 

    try {
        const { usuarioid, codigopostal, direcciontexto, pais, provincia, ciudad, telefono, principal, destinatario } = req.body;

        if (!usuarioid) {
            return res.status(400).json({ error: 'El usuarioid es requerido' });
        }

        if (principal) {
            const desactivarQuery = `
                UPDATE direccion 
                SET principal = false 
                WHERE usuarioid = $1 AND principal = true
            `;
            await client.query(desactivarQuery, [usuarioid]);
        }

        const query = `
            INSERT INTO direccion (usuarioid, codigopostal, direcciontexto, pais, provincia, ciudad, telefono, principal, destinatario)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING direccionid
        `;
        const values = [usuarioid, codigopostal, direcciontexto, pais, provincia, ciudad, telefono, principal, destinatario];

        const result = await client.query(query, values);

        res.status(200).json({ message: 'Dirección registrada con éxito', direccionid: result.rows[0].direccionid });
    } catch (err) {
        console.error('Error al registrar la dirección:');
        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

const obtenerDireccionesCliente = async (req, res) => {
    const client = await pool.connect(); 

    try {
        const { id } = req.params; 

        const query = `
            SELECT direccionid, codigopostal, direcciontexto, pais, provincia, ciudad, telefono, principal, destinatario
            FROM direccion
            WHERE usuarioid = $1
            ORDER BY principal DESC
        `;
        const values = [id];

        const result = await client.query(query, values);

        res.status(200).json(result.rows);
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

const cambiarDireccionPrincipalCliente = async (req, res) => {
    const client = await pool.connect();

    try {
        const { usuarioid, direccionid } = req.body;

        if (!usuarioid || !direccionid) {
            return res.status(400).json({ error: 'El usuarioid y direccionid son requeridos' });
        }
        const desactivarQuery = `
            UPDATE direccion 
            SET principal = false 
            WHERE usuarioid = $1 AND principal = true
        `;
        await client.query(desactivarQuery, [usuarioid]);

        const activarQuery = `
            UPDATE direccion 
            SET principal = true 
            WHERE direccionid = $1 AND usuarioid = $2
        `;
        await client.query(activarQuery, [direccionid, usuarioid]);

        res.status(200).json({ message: 'Dirección principal actualizada con éxito' });
    } catch (err) {
        console.error('Error al cambiar la dirección principal:');
        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

const obtenerDireccionPrincipalCliente = async (req, res) => {
    const client = await pool.connect(); 

    try {
        const { id } = req.params;

        const query = `
            SELECT direccionid, codigopostal, direcciontexto, pais, provincia, ciudad, telefono, principal, destinatario
            FROM direccion
            WHERE usuarioid = $1 AND principal = true
        `;
        const values = [id];

        const result = await client.query(query, values);

        if (result.rows.length > 0) {
            res.status(200).json(result.rows[0]);
        } else {
            res.status(200).json(null);
        }
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

//------------------------Reseña-------------------------------------------------------------
// Función para emitir una reseña
const emitirReviewProductoCliente = async (req, res) => {
    try {
        const { productoid, usuarioid, ventaid, estrellas, comentario } = req.body;

        // Validar que el usuario tenga el rol de Cliente
        const client = await pool.connect();

        const rolQuery = `
            SELECT r.nombre FROM rol r
            JOIN rol_usuario ru ON r.rolid = ru.rolid
            WHERE ru.usuarioid = $1 AND r.nombre = 'Cliente'
        `;
        const rolResult = await client.query(rolQuery, [usuarioid]);

        if (rolResult.rows.length === 0) {
            client.release();
            return res.status(403).json({ error: 'El usuario no tiene el rol de Cliente' });
        }

        // Validar que el producto exista y que el cliente haya comprado el producto
        const ventaQuery = `
            SELECT 1 FROM venta v
            JOIN detalleventa dv ON v.ventaid = dv.ventaid
            WHERE v.ventaid = $1 AND dv.productoid = $2 AND v.usuarioid = $3
        `;
        const ventaResult = await client.query(ventaQuery, [ventaid, productoid, usuarioid]);

        if (ventaResult.rows.length === 0) {
            client.release();
            return res.status(400).json({ error: 'El cliente no compró este producto en la venta especificada' });
        }

        // Insertar la reseña
        const insertQuery = `
            INSERT INTO resena (productoid, usuarioid, ventaid, estrellas, comentario, createdAT)
            VALUES ($1, $2, $3, $4, $5, CURRENT_DATE) RETURNING resenaid
        `;
        const values = [productoid, usuarioid, ventaid, estrellas, comentario];
        const result = await client.query(insertQuery, values);

        client.release();
        res.status(201).json({ message: 'Reseña registrada con éxito', resenaid: result.rows[0].resenaid });
    } catch (err) {
        console.error('Error al emitir la reseña:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Función para obtener reseñas de un producto
const obtenerReviewProductoCliente = async (req, res) => {
    try {
        const { productoid } = req.params;

        const client = await pool.connect();

        const query = `
            SELECT 
                r.resenaid,
                r.estrellas,
                r.comentario AS comentario,
                r.createdAT,
                u.nombres AS usuario_nombres,
                u.apellidos AS usuario_apellidos
            FROM resena r
            JOIN usuario u ON r.usuarioid = u.usuarioid
            WHERE r.productoid = $1
            ORDER BY r.createdAT DESC
        `;
        const values = [productoid];

        const result = await client.query(query, values);
        client.release();

        if (result.rows.length > 0) {
            res.status(200).json(result.rows);
        } else {
            res.status(404).json({ error: 'No se encontraron reseñas para este producto' });
        }
    } catch (err) {
        console.error('Error al obtener reseñas:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const obtenerReviewCliente = async (req, res) => {

    try {
        const { usuarioid } = req.params;

        const client = await pool.connect();
        const query = `SELECT u.nombres, u.apellidos, u.email, r.estrellas, r.comentario, r.createdat, p.titulo FROM resena r
        join usuario u on r.usuarioid = u.usuarioid
        join producto p on r.productoid = p.productoid
        WHERE r.usuarioid = $1`;
       
        const values = [usuarioid];

        const result = await client.query(query, values);
        client.release();

        if (result.rows.length > 0) {
            res.status(200).json(result.rows);
        } else {
            res.status(404).json({ error: 'Cliente no encontrado' });
        }
    } catch (err) {

        res.status(500).json({ error: 'Error en el servidor' });
    }
}

module.exports = {
    listarClientes,
    registrarCliente,
    obtenerCliente,
    actualizarCliente, 
    eliminarCliente,
    cambiarPassword,
    obtenerClienteConRol,
    registroDireccionCliente,
    obtenerDireccionesCliente,
    cambiarDireccionPrincipalCliente,
    obtenerDireccionPrincipalCliente,
    listarDirecciones,
    obtenerOrdenesCliente,
    obtenerDetallesCliente,
    emitirReviewProductoCliente,
    obtenerReviewProductoCliente,
    obtenerReviewCliente,
};
