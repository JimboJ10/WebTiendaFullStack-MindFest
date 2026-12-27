const {isIP} = require('node:net');

// Nginx y Node comparten el host. Nginx sustituye estos dos campos en cada petición.
function behindProxy(env = process.env) {
    return env.NODE_ENV === 'production' && env.TRUST_LOCAL_PROXY === 'true';
}

function clientAddress(req, proxied) {
    const peer = req.socket.remoteAddress;
    if (!proxied) return peer;
    const address = req.headers['x-forwarded-for'];
    if (peer !== '127.0.0.1' || req.headers['x-forwarded-proto'] !== 'https' ||
        typeof address !== 'string' || !isIP(address)) return null;
    return address;
}

function requireProxy(req,res,next) {
    if (!clientAddress(req,true)) {
        res.statusCode = 403;
        res.end();
        return;
    }
    next();
}

module.exports = {behindProxy,clientAddress,requireProxy};
