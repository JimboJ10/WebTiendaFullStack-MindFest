const bcrypt = require('bcrypt-nodejs');
const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const pool = require('../db/pool');

const login = async (req, res) => {
    try {
        const { email, password, twoFactorCode } = req.body;

        console.log('🔐 Iniciando proceso de login para:', email);

        // Buscar usuario con información de rol
        const userResult = await pool.query(`
            SELECT 
                u.usuarioid, u.nombres, u.apellidos, u.email, u.password, 
                u.estado, u.two_factor_enabled, u.two_factor_secret, u.tipo_usuario,
                r.nombre as rol,
                e.empleadoid,
                e.estado_empleado
            FROM usuario u
            LEFT JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            LEFT JOIN rol r ON ru.rolid = r.rolid
            LEFT JOIN empleado e ON u.usuarioid = e.usuarioid
            WHERE u.email = $1
        `, [email]);

        if (userResult.rows.length === 0) {
            console.log('❌ Usuario no encontrado:', email);
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }

        const user = userResult.rows[0];
        console.log('👤 Usuario encontrado:', { 
            id: user.usuarioid, 
            email: user.email, 
            rol: user.rol,
            estado: user.estado 
        });

        // Verificar estado del usuario
        if (user.estado !== 'Activo') {
            console.log('❌ Usuario inactivo:', user.estado);
            return res.status(423).json({ error: 'Cuenta inactiva' });
        }

        // Verificar que tenga rol de Admin o Encargado de Compras
        if (!user.rol || !['Admin', 'Encargado de Compras'].includes(user.rol)) {
            console.log('❌ Rol no autorizado:', user.rol);
            return res.status(403).json({ error: 'No tienes permisos para acceder al panel administrativo' });
        }

        // Verificar estado del empleado si aplica
        if (user.empleadoid && user.estado_empleado !== 'Activo') {
            console.log('❌ Empleado inactivo:', user.estado_empleado);
            return res.status(423).json({ error: 'Empleado inactivo' });
        }

        // Verificar contraseña usando bcrypt-nodejs con callback
        const validPassword = await new Promise((resolve, reject) => {
            bcrypt.compare(password, user.password, (err, result) => {
                if (err) {
                    console.error('❌ Error al comparar contraseñas:', err);
                    reject(err);
                } else {
                    resolve(result);
                }
            });
        });

        if (!validPassword) {
            console.log('❌ Contraseña incorrecta para:', email);
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }

        console.log('✅ Contraseña verificada correctamente');

        // Verificar 2FA si está habilitado
        if (user.two_factor_enabled) {
            console.log('🔐 2FA habilitado para el usuario');
            
            if (!twoFactorCode) {
                console.log('📱 Solicitando código 2FA');
                return res.status(200).json({
                    requiresTwoFactor: true,
                    usuario: {
                        usuarioid: user.usuarioid,
                        nombres: user.nombres,
                        apellidos: user.apellidos,
                        email: user.email,
                        rol: user.rol
                    }
                });
            }

            const verified = speakeasy.totp.verify({
                secret: user.two_factor_secret,
                encoding: 'base32',
                token: twoFactorCode,
                window: 2
            });

            if (!verified) {
                console.log('❌ Código 2FA inválido');
                return res.status(401).json({ error: 'Código 2FA inválido' });
            }
            
            console.log('✅ Código 2FA verificado correctamente');
        }

        // Generar token JWT
        const tokenPayload = { 
            id: user.usuarioid, 
            email: user.email, 
            nombres: user.nombres,
            apellidos: user.apellidos,
            rol: user.rol,
            tipo_usuario: user.tipo_usuario,
            empleadoid: user.empleadoid
        };

        const token = jwt.sign(
            tokenPayload,
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        console.log('✅ Login exitoso para:', email, 'con rol:', user.rol);

        res.status(200).json({
            success: true,
            token,
            usuario: {
                usuarioid: user.usuarioid,
                nombres: user.nombres,
                apellidos: user.apellidos,
                email: user.email,
                rol: user.rol,
                empleadoid: user.empleadoid
            }
        });

    } catch (error) {
        console.error('❌ Error en login:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

module.exports = {
    login
};