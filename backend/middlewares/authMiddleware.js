const jwt = require('jsonwebtoken');
require('dotenv').config();

const authMiddleware = (req, res, next) => {
    try {
        // Obtener token del header Authorization
        const authHeader = req.headers['authorization'];
        let token = authHeader;

        // Si viene con formato "Bearer TOKEN", extraer solo el token
        if (authHeader && authHeader.startsWith('Bearer ')) {
            token = authHeader.split(' ')[1];
        }

        if (!token) {
            return res.status(401).json({ 
                success: false,
                message: 'Acceso no autorizado - Token faltante' 
            });
        }

        // Verificar y decodificar el token
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        
        // Configurar req.user con TODA la información
        req.user = {
            id: decoded.sub || decoded.usuarioid || decoded.id,
            usuarioid: decoded.usuarioid || decoded.sub || decoded.id,
            email: decoded.email,
            nombres: decoded.nombres,
            apellidos: decoded.apellidos,
            rol: decoded.rol,
            rolid: decoded.rolid,
            tipo_usuario: decoded.tipo_usuario,
            nivel_acceso: decoded.nivel_acceso,
            ...decoded // Incluir todo el payload decodificado
        };
        
        console.log('Usuario autenticado en middleware:', {
            id: req.user.id,
            usuarioid: req.user.usuarioid,
            email: req.user.email,
            rol: req.user.rol
        }); // Para debug

        next();

    } catch (error) {
        console.error('Error en authMiddleware:', error);
        
        if (error.name === 'JsonWebTokenError') {
            return res.status(403).json({ 
                success: false,
                message: 'Token inválido' 
            });
        }
        
        if (error.name === 'TokenExpiredError') {
            return res.status(403).json({ 
                success: false,
                message: 'Token expirado' 
            });
        }
        
        return res.status(403).json({ 
            success: false,
            message: 'Error de autenticación' 
        });
    }
};

module.exports = { authMiddleware };