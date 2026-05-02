const bcrypt = require('bcrypt-nodejs');
const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const pool = require('../db/pool');

const loginCliente = async (req, res) => {
    try {
        const { email, password, twoFactorCode } = req.body;

        console.log('🔐 Iniciando login de cliente para:', email);

        // Buscar usuario cliente
        const userResult = await pool.query(`
            SELECT 
                u.usuarioid, u.nombres, u.apellidos, u.email, u.password, 
                u.estado, u.two_factor_enabled, u.two_factor_secret, u.tipo_usuario,
                r.nombre as rol
            FROM usuario u
            LEFT JOIN rol_usuario ru ON u.usuarioid = ru.usuarioid
            LEFT JOIN rol r ON ru.rolid = r.rolid
            WHERE u.email = $1
        `, [email]);

        if (userResult.rows.length === 0) {
            console.log('❌ Usuario no encontrado:', email);
            return res.status(401).json({ error: 'Usuario no encontrado' });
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
            return res.status(423).json({ error: 'Cuenta inactiva. Contacta al administrador' });
        }

        // Verificar que sea cliente (rol Cliente o sin rol específico)
        if (user.rol && user.rol !== 'Cliente') {
            console.log('❌ No es cliente, rol:', user.rol);
            return res.status(403).json({ error: 'Esta cuenta no tiene acceso a la tienda' });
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
            return res.status(401).json({ error: 'Credenciales incorrectas' });
        }

        console.log('✅ Contraseña verificada correctamente');

        // Verificar 2FA si está habilitado
        if (user.two_factor_enabled) {
            console.log('🔐 2FA habilitado para el cliente');
            
            if (!twoFactorCode) {
                console.log('📱 Solicitando código 2FA');
                return res.status(200).json({
                    requiresTwoFactor: true,
                    usuario: {
                        usuarioid: user.usuarioid,
                        nombres: user.nombres,
                        apellidos: user.apellidos,
                        email: user.email,
                        rol: user.rol || 'Cliente'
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

        // Generar token JWT para cliente
        const tokenPayload = { 
            id: user.usuarioid, 
            usuarioid: user.usuarioid,
            email: user.email, 
            nombres: user.nombres,
            apellidos: user.apellidos,
            rol: user.rol || 'Cliente',
            tipo_usuario: user.tipo_usuario || 'Cliente'
        };

        const token = jwt.sign(
            tokenPayload,
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );

        console.log('✅ Login exitoso para cliente:', email, 'con rol:', user.rol || 'Cliente');

        res.status(200).json({
            success: true,
            token,
            usuario: {
                usuarioid: user.usuarioid,
                nombres: user.nombres,
                apellidos: user.apellidos,
                email: user.email,
                rol: user.rol || 'Cliente'
            }
        });

    } catch (error) {
        console.error('❌ Error en login de cliente:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

module.exports = {
    loginCliente
};