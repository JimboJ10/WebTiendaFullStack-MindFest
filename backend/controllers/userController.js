const pool = require('../db/pool');
const bcrypt = require('bcrypt-nodejs');
const { solicitarRestablecimiento, restablecerPassword } = require('./recovery')('admin');


// Cambiar contraseña para cualquier usuario autenticado (Admin o Encargado de Compras)
const cambiarPassword = async (req, res) => {
    try {
        const { id: usuarioid, rol } = req.user; // Del token JWT
        const { currentPassword, newPassword } = req.body;
        if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' ||
            newPassword.length < 8 || Buffer.byteLength(newPassword) > 72) {
            return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres y como máximo 72 bytes' });
        }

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


            // Verificar contraseña actual usando bcrypt-nodejs con callback
            const validPassword = await new Promise((resolve, reject) => {
                bcrypt.compare(currentPassword, user.password, (err, result) => {
                    if (err) {
                        console.error('❌ Error al comparar contraseñas:');
                        reject(err);
                    } else {
                        resolve(result);
                    }
                });
            });

            if (!validPassword) {
                return res.status(400).json({ 
                    error: 'La contraseña actual es incorrecta' 
                });
            }

            // Encriptar nueva contraseña usando bcrypt-nodejs
            const hashedPassword = await new Promise((resolve, reject) => {
                bcrypt.hash(newPassword, bcrypt.genSaltSync(10), null, (err, hash) => {
                    if (err) {
                        console.error('❌ Error al encriptar contraseña:');
                        reject(err);
                    } else {
                        resolve(hash);
                    }
                });
            });

            // Actualizar contraseña
            const updateQuery = `
                UPDATE usuario 
                SET password = $1, fecha_actualizacion = CURRENT_TIMESTAMP 
                WHERE usuarioid = $2
            `;
            await client.query(updateQuery, [hashedPassword, usuarioid]);
            require('../middlewares/session').revokeUser(usuarioid);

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