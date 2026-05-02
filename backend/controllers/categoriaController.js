const pool = require('../db/pool');

const listarCategorias = async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM categoria ORDER BY nombrecategoria ASC');
        res.status(200).json(result.rows);
    } catch (err) {
        console.error('Error al listar categorías:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const registrarCategoria = async (req, res) => {
    try {
        const { nombrecategoria } = req.body;
        
        if (!nombrecategoria) {
            return res.status(400).json({ error: 'El nombre de la categoría es requerido' });
        }
        
        const result = await pool.query(
            'INSERT INTO categoria (nombrecategoria) VALUES ($1) RETURNING *',
            [nombrecategoria]
        );
        
        res.status(201).json({
            message: 'Categoría creada con éxito',
            categoria: result.rows[0]
        });
    } catch (err) {
        console.error('Error al crear categoría:', err);
        
        if (err.code === '23505') {
            return res.status(400).json({ error: 'Ya existe una categoría con ese nombre' });
        }
        
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const obtenerCategoria = async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await pool.query(
            'SELECT * FROM categoria WHERE categoriaid = $1',
            [id]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Categoría no encontrada' });
        }
        
        res.status(200).json(result.rows[0]);
    } catch (err) {
        console.error('Error al obtener categoría:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const actualizarCategoria = async (req, res) => {
    try {
        const { id } = req.params;
        const { nombrecategoria } = req.body;
        
        if (!nombrecategoria) {
            return res.status(400).json({ error: 'El nombre de la categoría es requerido' });
        }
        
        const result = await pool.query(
            'UPDATE categoria SET nombrecategoria = $1 WHERE categoriaid = $2 RETURNING *',
            [nombrecategoria, id]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Categoría no encontrada' });
        }
        
        res.status(200).json({
            message: 'Categoría actualizada con éxito',
            categoria: result.rows[0]
        });
    } catch (err) {
        console.error('Error al actualizar categoría:', err);
        
        if (err.code === '23505') {
            return res.status(400).json({ error: 'Ya existe una categoría con ese nombre' });
        }
        
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const eliminarCategoria = async (req, res) => {
    try {
        const { id } = req.params;
        
        // Verificar si hay productos asociados
        const productosAsociados = await pool.query(
            'SELECT COUNT(*) FROM producto WHERE categoriaid = $1',
            [id]
        );
        
        if (parseInt(productosAsociados.rows[0].count) > 0) {
            return res.status(400).json({ 
                error: 'No se puede eliminar la categoría porque tiene productos asociados' 
            });
        }
        
        const result = await pool.query(
            'DELETE FROM categoria WHERE categoriaid = $1 RETURNING *',
            [id]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Categoría no encontrada' });
        }
        
        res.status(200).json({ message: 'Categoría eliminada con éxito' });
    } catch (err) {
        console.error('Error al eliminar categoría:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

module.exports = {
    listarCategorias,
    registrarCategoria,
    obtenerCategoria,
    actualizarCategoria,
    eliminarCategoria
};