const pool = require('../db/pool');
const passwords = require('../services/passwords');
const { solicitarRestablecimiento, restablecerPassword } = require('./recovery')('admin');


// Cambiar contraseña para cualquier usuario autenticado (Admin o Encargado de Compras)
const cambiarPassword = async (req, res) => {
    try {
        const { id: usuarioid, rol } = req.user; // Del token JWT
        const { currentPassword, newPassword } = req.body;
        if (typeof currentPassword !== 'string' || !passwords.valid(newPassword)) {
            return res.status(400).json({ error: passwords.message });
        }

        // Validaciones básicas
        if (!currentPassword || !newPassword) {
            return res.status(400).json({ 
                error: 'La contraseña actual y nueva son requeridas' 
            });
        }

        const client = await pool.connect();

        try {
            // Verificar que el usuario existe y tiene rol autorizado
            const userQuery = `
                SELECT u.password, u.nombres, u.apellidos, r.nombre as rol 
                FROM usuario u
                LEFT JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
                LEFT JOIN rol r ON ru.rolid = r.rolid
                WHERE u.usuarioid = $1 AND u.estado = 'Activo'
                AND (r.nombre IN ('Admin', 'Encargado de Compras') OR u.tipo_usuario = 'Administrador')
            `;
            const userResult = await client.query(userQuery, [usuarioid]);

            if (userResult.rows.length === 0) {
                return res.status(404).json({ 
                    error: 'Usuario no encontrado o sin permisos para cambiar contraseña' 
                });
            }

            const user = userResult.rows[0];


            const validPassword = await passwords.verify(currentPassword, user.password);

            if (!validPassword) {
                return res.status(400).json({ 
                    error: 'La contraseña actual es incorrecta' 
                });
            }

            const hashedPassword = await passwords.hash(newPassword);

            // Actualizar contraseña
            const updateQuery = `
                UPDATE usuario 
                SET password = $1, fecha_actualizacion = CURRENT_TIMESTAMP 
                WHERE usuarioid = $2 AND password = $3
            `;
            const changed = await client.query(updateQuery, [hashedPassword, usuarioid,user.password]);
            if (!changed.rowCount) return res.status(409).json({ error: 'Vuelve a iniciar sesión' });
            await require('../middlewares/session').revokeUser(usuarioid);
            require('../services/securityNotice')(req.user,'Se cambió tu contraseña','password_changed');

            res.status(200).json({ 
                message: 'Contraseña actualizada exitosamente',
                usuario: {
                    nombres: user.nombres,
                    apellidos: user.apellidos,
                    rol: user.rol
                }
            });

        } finally {
            client.release();
        }

    } catch (err) {
        console.error('❌ Error al cambiar contraseña:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

module.exports = {
    cambiarPassword,
    solicitarRestablecimiento,
    restablecerPassword
};
