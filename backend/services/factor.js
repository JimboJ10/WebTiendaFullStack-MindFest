const { randomBytes, createCipheriv, createDecipheriv, createHmac } = require('node:crypto');
const speakeasy = require('speakeasy');
const pool = require('../db/pool');

function key() {
    if (!/^[a-f0-9]{64}$/i.test(process.env.MFA_ENCRYPTION_KEY || '') ||
        process.env.MFA_ENCRYPTION_KEY === process.env.JWT_SECRET) {
        throw Error('Configura una clave independiente MFA_ENCRYPTION_KEY de 32 bytes hexadecimales');
    }
    return Buffer.from(process.env.MFA_ENCRYPTION_KEY,'hex');
}
function encrypt(id, secret) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(), iv);
    cipher.setAAD(Buffer.from('usuario:' + id));
    const data = Buffer.concat([cipher.update(secret,'utf8'), cipher.final(), cipher.getAuthTag()]);
    return 'v1:' + Buffer.concat([iv,data]).toString('base64url');
}
function decrypt(id, stored) {
    if (!stored?.startsWith('v1:')) throw Error('Se requiere migrar los factores');
    const data = Buffer.from(stored.slice(3),'base64url');
    const decipher = createDecipheriv('aes-256-gcm',key(),data.subarray(0,12));
    decipher.setAAD(Buffer.from('usuario:' + id));
    decipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([decipher.update(data.subarray(12,-16)),decipher.final()]).toString('utf8');
}
const mandatory = user => user.rol === 'Admin' &&
    (process.env.NODE_ENV === 'production' || process.env.ADMIN_REQUIRE_2FA === 'true');
const digest = (id,code) => createHmac('sha256',key()).update('recovery:' + id + ':' + code).digest('hex');
function issue(id) {
    const codes = Array.from({length:8},()=>randomBytes(10).toString('hex').toUpperCase());
    return { codes, hashes: codes.map(code=>digest(id,code)) };
}

// El contador persiste para que otra sesión no pueda canjear el mismo TOTP.
async function consume(user, code) {
    if (typeof code !== 'string' || !user.two_factor_enabled) return false;
    const id = user.usuarioid;
    if (/^[a-f0-9]{20}$/i.test(code)) {
        const result = await pool.query(`UPDATE seguridad.factor SET codigos=array_remove(codigos,$2)
            WHERE usuarioid=$1 AND $2=ANY(codigos)`,[id,digest(id,code.toUpperCase())]);
        return result.rowCount === 1 ? 'recovery' : false;
    }
    if (!/^\d{6}$/.test(code)) return false;
    const time = Math.floor(Date.now()/1000);
    const match = speakeasy.totp.verifyDelta({ secret: decrypt(id,user.two_factor_secret),
        token:code, encoding:'base32', time, window:1 });
    if (!match) return false;
    const step = Math.floor(time/30) + match.delta;
    const result = await pool.query(`INSERT INTO seguridad.factor(usuarioid,ultimo_paso) VALUES ($1,$2)
        ON CONFLICT(usuarioid) DO UPDATE SET ultimo_paso=EXCLUDED.ultimo_paso
        WHERE seguridad.factor.ultimo_paso < EXCLUDED.ultimo_paso`,[id,step]);
    return result.rowCount === 1 ? 'totp' : false;
}

// Verificar la clave antes de aceptar sesiones y migrar el formato previo de forma atómica.
async function initialize() {
    key();
    const db = await pool.connect();
    try {
        await db.query('BEGIN');
        await db.query('SELECT 1 FROM seguridad.factor LIMIT 0');
        const {rows} = await db.query('SELECT usuarioid,two_factor_secret FROM usuario WHERE two_factor_secret IS NOT NULL FOR UPDATE');
        for (const {usuarioid:id,two_factor_secret:secret} of rows) {
            if (secret.startsWith('v1:')) decrypt(id,secret);
            else await db.query('UPDATE usuario SET two_factor_secret=$1 WHERE usuarioid=$2',[encrypt(id,secret),id]);
        }
        await db.query('COMMIT');
    } catch (err) {
        await db.query('ROLLBACK');
        throw err;
    } finally { db.release(); }
}
module.exports = { mandatory, encrypt, decrypt, issue, consume, initialize };
