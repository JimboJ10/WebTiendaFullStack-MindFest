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

// Cambiar contraseña para cualquier usuario autenticado (Admin o Encargado de Compras)
const cambiarPassword = async (req, res) => {
    try {
        const { id: usuarioid, rol } = req.user; // Del token JWT
        const { currentPassword, newPassword } = req.body;

        console.log('🔐 Cambio de contraseña solicitado por:', { usuarioid, rol });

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
            console.log('👤 Usuario encontrado para cambio de contraseña:', { 
                nombres: user.nombres, 
                rol: user.rol 
            });

            // Verificar contraseña actual usando bcrypt-nodejs con callback
            const validPassword = await new Promise((resolve, reject) => {
                bcrypt.compare(currentPassword, user.password, (err, result) => {
                    if (err) {
                        console.error('❌ Error al comparar contraseñas:', err);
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
                        console.error('❌ Error al encriptar contraseña:', err);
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

            console.log('✅ Contraseña actualizada exitosamente para usuario:', usuarioid);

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
        console.error('❌ Error al cambiar contraseña:', err);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Solicitar restablecimiento de contraseña
const solicitarRestablecimiento = async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ error: 'El email es requerido' });
        }

        const client = await pool.connect();

        try {
            // Verificar usuarios con rol Admin o Encargado de Compras
            const userQuery = `
                SELECT u.usuarioid, u.nombres, u.apellidos, u.email, r.nombre as rol 
                FROM usuario u
                LEFT JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
                LEFT JOIN rol r ON ru.rolid = r.rolid
                WHERE LOWER(u.email) = LOWER($1) 
                AND u.estado = 'Activo'
                AND (r.nombre IN ('Admin', 'Encargado de Compras') OR u.tipo_usuario = 'Administrador')
            `;
            const userResult = await client.query(userQuery, [email]);

            if (userResult.rows.length === 0) {
                // Verificar si existe pero no tiene permisos
                const checkUserQuery = `SELECT email FROM usuario WHERE LOWER(email) = LOWER($1)`;
                const checkResult = await client.query(checkUserQuery, [email]);
                
                if (checkResult.rows.length > 0) {
                    return res.status(403).json({ 
                        error: 'Este email existe pero no tiene permisos para acceder al panel administrativo' 
                    });
                }
                
                return res.status(404).json({ 
                    error: 'No se encontró una cuenta autorizada con este email' 
                });
            }

            const usuario = userResult.rows[0];

            // Generar token
            const token = jwt.sign({ 
                email: email, 
                usuarioid: usuario.usuarioid,
                rol: usuario.rol,
                tipo: 'password_reset'
            }, process.env.JWT_SECRET, { expiresIn: '1h' });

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
                            <p style="color: #555;"><strong>Rol:</strong> ${usuario.rol}</p>
                            <p style="color: #555;"><strong>Este enlace es válido por 1 hora únicamente.</strong></p>
                            
                            <div style="text-align: center; margin: 30px 0;">
                                <a href="${resetLink}" 
                                   style="display: inline-block; padding: 15px 30px; background: #007bff;
                                          color: white; text-decoration: none; border-radius: 8px; font-weight: bold;">
                                    🔑 Restablecer Contraseña
                                </a>
                            </div>
                            
                            <div style="background: #fff3cd; padding: 15px; margin: 20px 0; border-radius: 5px; border-left: 4px solid #ffc107;">
                                <h4 style="color: #856404; margin: 0 0 10px 0;">⚠️ Información importante:</h4>
                                <ul style="color: #856404; margin: 0; padding-left: 20px;">
                                    <li>Este enlace expira en 1 hora</li>
                                    <li>Solo funciona para cuentas autorizadas</li>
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

            res.status(200).json({ 
                message: 'Se ha enviado un enlace de restablecimiento a tu email. Revisa tu bandeja de entrada.',
                info: 'El enlace expira en 1 hora.'
            });

        } finally {
            client.release();
        }

    } catch (error) {
        console.error('❌ Error en solicitarRestablecimiento:', error);
        
        let errorMessage = 'Error al enviar el email. Inténtalo nuevamente.';
        
        if (error.code === 'EAUTH') {
            errorMessage = 'Error de autenticación del email. Contacta al administrador del sistema.';
        } else if (error.code === 'ECONNECTION') {
            errorMessage = 'Error de conexión con el servidor de email.';
        }

        res.status(500).json({ 
            error: errorMessage,
            debug: process.env.NODE_ENV === 'development' ? error.message : undefined
        });
    }
};

// Restablecer contraseña con token
const restablecerPassword = async (req, res) => {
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

        // Verificar que el token es para reset de contraseña
        if (decoded.tipo !== 'password_reset') {
            return res.status(401).json({ 
                error: 'Token no válido para restablecimiento de contraseña' 
            });
        }

        const client = await pool.connect();

        try {
            // Verificar que el usuario existe y está activo
            const userQuery = `
                SELECT u.usuarioid, u.nombres, u.apellidos, r.nombre as rol 
                FROM usuario u
                LEFT JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
                LEFT JOIN rol r ON ru.rolid = r.rolid
                WHERE u.email = $1 AND u.usuarioid = $2 AND u.estado = 'Activo'
                AND (r.nombre IN ('Admin', 'Encargado de Compras') OR u.tipo_usuario = 'Administrador')
            `;
            const userResult = await client.query(userQuery, [decoded.email, decoded.usuarioid]);

            if (userResult.rows.length === 0) {
                return res.status(404).json({ 
                    error: 'Usuario no encontrado o inactivo' 
                });
            }

            // Encriptar nueva contraseña usando bcrypt-nodejs
            const hashedPassword = await new Promise((resolve, reject) => {
                bcrypt.hash(newPassword, bcrypt.genSaltSync(10), null, (err, hash) => {
                    if (err) {
                        console.error('❌ Error al encriptar contraseña:', err);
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
            await client.query(updateQuery, [hashedPassword, decoded.usuarioid]);

            res.status(200).json({ 
                message: 'Contraseña restablecida exitosamente. Ya puedes iniciar sesión con tu nueva contraseña.' 
            });

        } finally {
            client.release();
        }

    } catch (error) {
        console.error('❌ Error al restablecer contraseña:', error);
        res.status(500).json({ 
            error: 'Error al restablecer la contraseña' 
        });
    }
};

module.exports = {
    cambiarPassword,
    solicitarRestablecimiento,
    restablecerPassword
};