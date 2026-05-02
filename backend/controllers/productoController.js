const pool = require('../db/pool');
const fs = require('fs');
const path = require('path');

const registrarProducto = async (req, res) => {
    const client = await pool.connect();
    
    try {
        const { titulo, precio, stock, categoria, descripcion, contenido, proveedor } = req.body;
        
        if (!req.files || !req.files.portada) {
            return res.status(400).json({ error: 'No se subió la imagen de portada' });
        }

        if (!proveedor) {
            return res.status(400).json({ error: 'Debe seleccionar un proveedor' });
        }

        const portada = req.files.portada.path.split('\\').join('/');

        await client.query('BEGIN');

        // 1. Registrar el producto con stock inicial 0
        const productoResult = await client.query(
            'INSERT INTO producto (titulo, precio, stock, categoriaid, descripcion, contenido, portada) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING productoid',
            [titulo, precio, 0, categoria, descripcion, contenido, portada] // ⚠️ Stock inicial 0
        );

        const productoid = productoResult.rows[0].productoid;

        // 2. Registrar el inventario con el proveedor y cantidad
        await client.query(
            'INSERT INTO inventario (productoid, cantidad, proveedorid) VALUES ($1, $2, $3)',
            [productoid, stock, proveedor]
        );

        // 3. Actualizar el stock del producto sumando todas las cantidades de inventario
        await client.query(
            `UPDATE producto SET stock = (
                SELECT COALESCE(SUM(cantidad), 0) 
                FROM inventario 
                WHERE productoid = $1
            ) WHERE productoid = $1`,
            [productoid]
        );

        await client.query('COMMIT');

        res.status(201).json({
            message: 'Producto registrado exitosamente',
            productoid: productoid,
            stock_total: stock,
            proveedor_id: proveedor
        });

    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error al registrar producto:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

const listarProductos = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT 
                p.productoid,
                p.titulo,
                p.precio,
                p.stock,
                p.categoriaid,
                p.descripcion,
                p.contenido,
                p.nventas,
                p.portada,
                c.nombrecategoria AS categoria,
                -- 🎯 Información adicional de proveedores
                COUNT(DISTINCT i.proveedorid) as total_proveedores,
                STRING_AGG(DISTINCT pr.nombre, ', ') as proveedores,
                -- Stock por proveedor principal (el que más stock tiene)
                (SELECT pr2.nombre 
                 FROM inventario i2 
                 JOIN proveedor pr2 ON i2.proveedorid = pr2.proveedorid 
                 WHERE i2.productoid = p.productoid 
                 ORDER BY i2.cantidad DESC 
                 LIMIT 1) as proveedor_principal
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            LEFT JOIN inventario i ON p.productoid = i.productoid
            LEFT JOIN proveedor pr ON i.proveedorid = pr.proveedorid
            GROUP BY p.productoid, c.nombrecategoria
            ORDER BY p.productoid DESC
        `);
        res.status(200).json(result.rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const obtenerPortada = (req, res) => {
    const portada = req.params.portada;
    const pathPortada = './uploads/productos/' + portada;

    fs.exists(pathPortada, (exists) => {
        if (exists) {
            res.sendFile(path.resolve(pathPortada));
        } else {
            res.status(404).json({ message: 'La imagen no existe' });
        }
    });
};

const obtenerProducto = async (req, res) => {
    try {
        const { id } = req.params;
        
        // CORREGIDO: Query directo sin función
        const result = await pool.query(`
            SELECT 
                p.productoid,
                p.titulo,
                p.precio,
                p.stock,
                p.categoriaid,
                p.descripcion,
                p.contenido,
                p.nventas,
                p.portada,
                c.nombrecategoria AS categoria
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            WHERE p.productoid = $1
        `, [id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ message: 'Producto no encontrado' });
        }

        res.status(200).json(result.rows[0]);
    } catch (err) {
        console.error('Error en obtenerProducto:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const actualizarProducto = async (req, res) => {
    try {
        const { id } = req.params;
        const { titulo, precio, stock, categoria, descripcion, contenido } = req.body;
        
        let portada = '';
        if (req.files && req.files.portada) {
            portada = req.files.portada.path.split('\\').join('/');
        } else {
            const existingProduct = await pool.query('SELECT portada FROM producto WHERE productoid = $1', [id]);
            if (existingProduct.rows.length === 0) {
                return res.status(404).json({ error: 'Producto no encontrado' });
            }
            portada = existingProduct.rows[0].portada;
        }

        // CORREGIDO: Query directo sin función
        await pool.query(
            `UPDATE producto SET 
                titulo = $2, 
                precio = $3, 
                stock = $4, 
                categoriaid = $5, 
                descripcion = $6, 
                contenido = $7, 
                portada = $8 
            WHERE productoid = $1`,
            [id, titulo, precio, stock, categoria, descripcion, contenido, portada]
        );

        res.status(200).json({ message: 'Producto actualizado correctamente' });
    } catch (err) {
        console.error('Error en actualizarProducto:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const eliminarProducto = async (req, res) => {
    const client = await pool.connect(); // Usar transacción para seguridad
    
    try {
        const { id } = req.params;

        await client.query('BEGIN'); // Iniciar transacción

        // Verificar que el producto existe
        const existingProduct = await client.query(
            'SELECT portada FROM producto WHERE productoid = $1', 
            [id]
        );
        
        if (existingProduct.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Producto no encontrado' });
        }

        const portada = existingProduct.rows[0].portada;

        // Verificar si hay ventas asociadas al producto
        const ventasAsociadas = await client.query(
            'SELECT COUNT(*) as total FROM detalleventa WHERE productoid = $1', 
            [id]
        );

        if (parseInt(ventasAsociadas.rows[0].total) > 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ 
                error: 'No se puede eliminar el producto porque tiene ventas asociadas. Considere desactivarlo en lugar de eliminarlo.' 
            });
        }

        // Verificar si hay reseñas asociadas
        const resenasAsociadas = await client.query(
            'SELECT COUNT(*) as total FROM resena WHERE productoid = $1', 
            [id]
        );

        if (parseInt(resenasAsociadas.rows[0].total) > 0) {
            // Eliminar reseñas primero
            await client.query('DELETE FROM resena WHERE productoid = $1', [id]);
        }

        // Verificar si hay carrito asociado
        const carritoAsociado = await client.query(
            'SELECT COUNT(*) as total FROM carrito WHERE productoid = $1', 
            [id]
        );

        if (parseInt(carritoAsociado.rows[0].total) > 0) {
            // Eliminar del carrito
            await client.query('DELETE FROM carrito WHERE productoid = $1', [id]);
        }

        // Verificar inventario asociado
        const inventarioAsociado = await client.query(
            'SELECT COUNT(*) as total FROM inventario WHERE productoid = $1', 
            [id]
        );

        if (parseInt(inventarioAsociado.rows[0].total) > 0) {
            // Eliminar registros de inventario primero
            await client.query('DELETE FROM inventario WHERE productoid = $1', [id]);
        }

        // Verificar si está en órdenes de compra
        const ordenesCompra = await client.query(
            'SELECT COUNT(*) as total FROM detalle_orden_compra WHERE productoid = $1', 
            [id]
        );

        if (parseInt(ordenesCompra.rows[0].total) > 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ 
                error: 'No se puede eliminar el producto porque está incluido en órdenes de compra. Considere desactivarlo en lugar de eliminarlo.' 
            });
        }

        // Ahora eliminar el producto
        await client.query('DELETE FROM producto WHERE productoid = $1', [id]);

        await client.query('COMMIT'); // Confirmar transacción

        // Eliminar la imagen del servidor si existe
        try {
            if (portada && fs.existsSync(path.resolve(portada))) {
                fs.unlinkSync(path.resolve(portada));
            }
        } catch (fsError) {
            console.log('No se pudo eliminar la imagen:', fsError.message);
        }

        res.status(200).json({ 
            message: 'Producto eliminado correctamente',
            detalles: 'Se eliminaron también los registros relacionados de inventario, reseñas y carrito'
        });

    } catch (err) {
        await client.query('ROLLBACK'); // Revertir transacción en caso de error
        console.error('Error en eliminarProducto:', err);
        
        // Mensaje de error más específico según el tipo de error
        let mensajeError = 'Error en el servidor';
        
        if (err.code === '23503') {
            mensajeError = 'No se puede eliminar el producto porque tiene datos relacionados. Contacte al administrador.';
        } else if (err.code === '23505') {
            mensajeError = 'Error de integridad de datos.';
        }
        
        res.status(500).json({ error: mensajeError });
    } finally {
        client.release(); // Liberar conexión
    }
};

const listarInventarioProducto = async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(`
            SELECT 
                i.inventarioid, 
                p.titulo AS nombreproducto,
                p.productoid,
                i.cantidad, 
                i.proveedorid,
                COALESCE(pr.nombre, 'Proveedor Desconocido') AS proveedor,
                pr.contacto,
                pr.telefono,
                pr.email,
                pr.estado as estado_proveedor,
                -- Calcular porcentaje del stock total
                ROUND((i.cantidad::numeric / NULLIF(p.stock, 0)) * 100, 2) as porcentaje_stock
            FROM inventario i
            JOIN producto p ON i.productoid = p.productoid
            LEFT JOIN proveedor pr ON i.proveedorid = pr.proveedorid
            WHERE i.productoid = $1
            ORDER BY i.cantidad DESC, pr.nombre
        `, [id]);

        res.status(200).json(result.rows);
    } catch (err) {
        console.error('Error en listarInventarioProducto:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const eliminarInventarioProducto = async (req, res) => {
    const client = await pool.connect();
    
    try {
        const inventarioId = parseInt(req.params.id);

        await client.query('BEGIN');

        // Obtener información del inventario antes de eliminar
        const inventarioInfo = await client.query(
            `SELECT i.productoid, i.cantidad, p.titulo, pr.nombre as proveedor
             FROM inventario i
             JOIN producto p ON i.productoid = p.productoid
             LEFT JOIN proveedor pr ON i.proveedorid = pr.proveedorid
             WHERE i.inventarioid = $1`,
            [inventarioId]
        );

        if (inventarioInfo.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Registro de inventario no encontrado' });
        }

        const { productoid, cantidad, titulo, proveedor } = inventarioInfo.rows[0];

        // Eliminar el registro de inventario
        await client.query('DELETE FROM inventario WHERE inventarioid = $1', [inventarioId]);

        // Actualizar stock total del producto
        await client.query(
            `UPDATE producto SET stock = (
                SELECT COALESCE(SUM(cantidad), 0) 
                FROM inventario 
                WHERE productoid = $1
            ) WHERE productoid = $1`,
            [productoid]
        );

        await client.query('COMMIT');

        res.status(200).json({ 
            message: 'Inventario eliminado correctamente',
            detalle: {
                producto: titulo,
                proveedor: proveedor,
                cantidad_eliminada: cantidad
            }
        });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error al eliminar inventario:', error);
        res.status(500).json({ error: 'Error al eliminar inventario' });
    } finally {
        client.release();
    }
};

const registrarInventarioProducto = async (req, res) => {
    const client = await pool.connect();
    
    try {
        const { productoid, cantidad, proveedor } = req.body;

        if (!proveedor || proveedor === '') {
            return res.status(400).json({ error: 'Debe seleccionar un proveedor válido' });
        }

        if (!cantidad || cantidad <= 0) {
            return res.status(400).json({ error: 'La cantidad debe ser mayor a 0' });
        }

        await client.query('BEGIN');

        // Verificar que el proveedor existe y está activo
        const proveedorExists = await client.query(
            'SELECT proveedorid, nombre, estado FROM proveedor WHERE proveedorid = $1',
            [proveedor]
        );

        if (proveedorExists.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'El proveedor seleccionado no existe' });
        }

        if (proveedorExists.rows[0].estado !== 'Activo') {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'El proveedor seleccionado no está activo' });
        }

        // Verificar si ya existe inventario para este producto y proveedor
        const inventarioExistente = await client.query(
            'SELECT inventarioid, cantidad FROM inventario WHERE productoid = $1 AND proveedorid = $2',
            [productoid, proveedor]
        );

        if (inventarioExistente.rows.length > 0) {
            // Actualizar cantidad existente
            const nuevaCantidad = parseInt(inventarioExistente.rows[0].cantidad) + parseInt(cantidad);
            
            await client.query(
                'UPDATE inventario SET cantidad = $1 WHERE productoid = $2 AND proveedorid = $3',
                [nuevaCantidad, productoid, proveedor]
            );
        } else {
            // Insertar nuevo registro de inventario
            await client.query(
                'INSERT INTO inventario (productoid, cantidad, proveedorid) VALUES ($1, $2, $3)',
                [productoid, cantidad, proveedor]
            );
        }

        // Actualizar stock total del producto
        await client.query(
            `UPDATE producto SET stock = (
                SELECT COALESCE(SUM(cantidad), 0) 
                FROM inventario 
                WHERE productoid = $1
            ) WHERE productoid = $1`,
            [productoid]
        );

        // Obtener el stock actualizado
        const stockActualizado = await client.query(
            'SELECT stock FROM producto WHERE productoid = $1',
            [productoid]
        );

        await client.query('COMMIT');

        res.status(201).json({
            message: 'Inventario registrado correctamente',
            proveedor: proveedorExists.rows[0].nombre,
            cantidad_agregada: cantidad,
            stock_total_actualizado: stockActualizado.rows[0].stock
        });

    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Error en registrarInventarioProducto:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        client.release();
    }
};

const obtenerProductoPorTitulo = async (req, res) => {
    try {
        const titulo = decodeURIComponent(req.params.titulo);
        const result = await pool.query(`
            SELECT p.*, c.nombrecategoria AS categoria 
            FROM producto p 
            JOIN categoria c ON p.categoriaid = c.categoriaid 
            WHERE p.titulo = $1
        `, [titulo]);

        if (result.rows.length === 0) {
            return res.status(404).json({ message: 'Producto no encontrado' });
        }

        res.status(200).json(result.rows[0]);
    } catch (err) {
        console.error('Error en obtenerProductoPorTitulo:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const obtenerReviewProductoPublico = async (req, res) => {
    try {
        const { productoid } = req.params;
        const result = await pool.query(`
            SELECT 
                r.resenaid,
                r.estrellas,
                r.comentario,
                r.createdat,
                u.nombres, 
                u.apellidos, 
                u.email
            FROM resena r
            JOIN usuario u ON r.usuarioid = u.usuarioid
            WHERE r.productoid = $1
            ORDER BY r.createdat DESC
        `, [productoid]);

        // Si no hay reseñas, devolver valores por defecto
        if (result.rows.length === 0) {
            return res.status(200).json({ 
                reviews: [], 
                rating: 0, 
                starCount: [0, 0, 0, 0, 0] 
            });
        }

        // Calcula el rating y el número de reseñas por estrellas
        const reviews = result.rows;
        const rating = reviews.reduce((acc, review) => acc + review.estrellas, 0) / reviews.length;
        const starCount = [0, 0, 0, 0, 0];
        reviews.forEach(review => {
            starCount[review.estrellas - 1]++;
        });

        res.status(200).json({ reviews, rating, starCount });
    } catch (err) {
        console.error('Error en obtenerReviewProductoPublico:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// función para buscar productos

const buscarProductos = async (req, res) => {
    try {
        const { termino } = req.query;
        const query = `
            SELECT 
                p.productoid, 
                p.titulo, 
                p.precio, 
                p.portada,
                c.nombrecategoria
            FROM producto p
            JOIN categoria c ON p.categoriaid = c.categoriaid
            WHERE LOWER(p.titulo) LIKE LOWER($1)
            LIMIT 5
        `;
        const result = await pool.query(query, [`%${termino}%`]);
        res.json(result.rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const obtenerProveedoresActivos = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT 
                proveedorid,
                nombre,
                contacto,
                email,
                telefono,
                ciudad,
                pais
            FROM proveedor 
            WHERE estado = 'Activo'
            ORDER BY nombre
        `);
        
        res.status(200).json(result.rows);
    } catch (err) {
        console.error('Error al obtener proveedores:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Verificar productos con stock mínimo
const verificar_stock_minimo = async (req, res) => {
    try {
        console.log('🔍 Verificando productos con stock mínimo...');
        
        // Obtener configuración de stock mínimo
        const configStock = await pool.query(`
            SELECT valor FROM configuracion_sistema 
            WHERE clave = 'stock_minimo_alerta' AND estado = 'Activo'
        `);
        
        const stockMinimo = configStock.rows.length > 0 ? parseInt(configStock.rows[0].valor) : 5;
        console.log('📊 Stock mínimo configurado:', stockMinimo);
        
        // 🔧 CORREGIR: Buscar productos con stock bajo - FIXED TYPE CASTING
        const productosStockBajo = await pool.query(`
            SELECT 
                p.productoid,
                p.titulo,
                p.stock,
                p.precio,
                p.portada,
                c.nombrecategoria,
                $1::integer as stock_minimo
            FROM producto p
            LEFT JOIN categoria c ON p.categoriaid = c.categoriaid
            WHERE p.stock <= $1::integer AND p.stock >= 0
            ORDER BY p.stock ASC, p.titulo ASC
        `, [stockMinimo]);
        
        // Calcular estadísticas
        const totalProductos = await pool.query('SELECT COUNT(*) as total FROM producto WHERE stock >= 0');
        const productosAgotados = await pool.query('SELECT COUNT(*) as total FROM producto WHERE stock = 0');
        
        // 🔧 CORREGIR: Filtrar productos con stock crítico usando JavaScript
        const productosStockCritico = productosStockBajo.rows.filter(p => 
            parseInt(p.stock) <= Math.floor(stockMinimo / 2)
        );
        
        const estadisticas = {
            total_productos: parseInt(totalProductos.rows[0].total),
            productos_stock_bajo: productosStockBajo.rows.length,
            productos_agotados: parseInt(productosAgotados.rows[0].total),
            productos_stock_critico: productosStockCritico.length,
            stock_minimo_configurado: stockMinimo,
            porcentaje_stock_bajo: totalProductos.rows[0].total > 0 
                ? ((productosStockBajo.rows.length / totalProductos.rows[0].total) * 100).toFixed(2)
                : 0
        };
        
        res.status(200).json({
            mensaje: 'Verificación de stock completada',
            productos_stock_bajo: productosStockBajo.rows,
            estadisticas: estadisticas,
            fecha_verificacion: new Date().toISOString(),
            requiere_atencion: productosStockBajo.rows.length > 0
        });
        
    } catch (err) {
        console.error('❌ Error al verificar stock mínimo:', err);
        res.status(500).json({ 
            error: 'Error al verificar stock mínimo',
            detalle: err.message 
        });
    }
};


module.exports = {
    registrarProducto,
    listarProductos,
    obtenerPortada,
    obtenerProducto,
    actualizarProducto,
    eliminarProducto,
    listarInventarioProducto,
    eliminarInventarioProducto,
    registrarInventarioProducto,
    obtenerProductoPorTitulo,
    obtenerReviewProductoPublico,
    buscarProductos,
    obtenerProveedoresActivos,
    verificar_stock_minimo
};
