const argon2 = require('argon2');
const bcrypt = require('bcryptjs');
const options = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const message = 'Usa de 8 a 128 caracteres con mayúscula, minúscula, número y símbolo.';
function valid(value) {
    if (typeof value !== 'string' || value.length > 256) return false;
    const length = Array.from(value).length;
    return length >= 8 && length <= 128 && /\p{Lu}/u.test(value) && /\p{Ll}/u.test(value)
        && /\p{N}/u.test(value) && /[\p{P}\p{S}]/u.test(value);
}
function hash(password) {
    return argon2.hash(password, options);
}
function legacy(encoded) {
    return typeof encoded === 'string' && /^\$2[aby]\$/.test(encoded);
}
async function verify(value, encoded) {
    if (typeof value !== 'string' || !value || value.length > 1024 || !encoded) return false;
    if (legacy(encoded)) return bcrypt.compare(value, encoded);
    return encoded.startsWith('$argon2id$') && argon2.verify(encoded, value);
}
module.exports = { valid, message, hash, verify, legacy };
