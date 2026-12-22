const jwt = require('jsonwebtoken');

const secret = process.env.JWT_SECRET;

exports.createToken = function(user) {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        sub: user.usuarioid,
        nombres: user.nombres,
        apellidos: user.apellidos,
        email: user.email,
        rol: user.rol,
        iat: now,
        exp: now + 86400
    };

    return jwt.sign(payload, secret);
};

exports.verifyToken = function(token) {
    try {
        return jwt.verify(token, secret);
    } catch (err) {
        return null;
    }
};
