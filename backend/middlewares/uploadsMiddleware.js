const multer = require('multer');
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const pool = require('../db/pool');
const { limit, throttled } = require('./session');

const directory = path.resolve(__dirname, '../uploads/productos');
const formats = new Map([
    ['image/png', 'png'], ['image/jpeg', 'jpeg'], ['image/jpg', 'jpeg'],
    ['image/webp', 'webp'], ['image/gif', 'gif']
]);
const readCover = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 16, parts: 18, fieldSize: 102400 },
    fileFilter(req, file, done) {
        if (!formats.has(file.mimetype)) return done(new Error('Formato inválido'));
        done(null, true);
    }
}).single('portada');

async function encodeCover(file) {
    const format = formats.get(file.mimetype);
    const signatures = { jpeg: 'ffd8ff', png: '89504e470d0a1a0a', gif: '47494638', webp: '52494646' };
    if (!format || !file.buffer.subarray(0, 8).toString('hex').startsWith(signatures[format]) ||
        (format === 'webp' && file.buffer.toString('ascii', 8, 12) !== 'WEBP')) {
        throw new Error('Cabecera de imagen inválida');
    }
    const image = sharp(file.buffer, {
        animated: true, limitInputPixels: 24000000, failOn: 'warning'
    });
    const info = await image.metadata();
    if (info.format !== format || (info.pages || 1) > 150 ||
        info.width * info.height > 24000000) throw new Error('Imagen inválida');
    if ((info.pages || 1) === 1) image.rotate();
    return image.webp({ quality: 90 }).timeout({ seconds: 10 }).toBuffer();
}

function uploadCover(req, res, next) {
    if (!req.is('multipart/form-data')) return next();
    return Promise.resolve(limit('cover:' + req.user.id, 20, 60000)).then(ok => {
        if (!ok) return throttled(res);
        return processCover(req,res,next);
    }).catch(next);
}

function processCover(req,res,next) {
    readCover(req, res, async err => {
        if (err) {
            const tooLarge = err.code === 'LIMIT_FILE_SIZE';
            return res.status(tooLarge ? 413 : 400).json({
                error: tooLarge ? 'La portada supera los 4 MB' : 'Formulario o formato de portada inválido'
            });
        }
        if (req.file) {
            try {
                req.cover = await encodeCover(req.file);
                delete req.file;
            } catch {
                return res.status(400).json({ error: 'Usa una imagen JPG, PNG, GIF o WebP válida' });
            }
        }
        next();
    });
}

async function saveCover(buffer) {
    const name = randomUUID() + '.webp';
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, name), buffer, { flag: 'wx' });
    return 'uploads/productos/' + name;
}

// Solo retiramos archivos propios, tras confirmar que ningún producto los utiliza.
async function discardCover(cover) {
    if (!/^uploads\/productos\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.webp$/.test(cover)) return;
    try {
        const { rowCount } = await pool.query('SELECT 1 FROM producto WHERE portada = $1 LIMIT 1', [cover]);
        if (!rowCount) await fs.unlink(path.join(directory, path.basename(cover)));
    } catch (err) {
        if (err.code !== 'ENOENT') console.error('No se pudo retirar la portada');
    }
}

async function obtenerPortada(req, res, next) {
    const file = req.params.portada;
    if (!/^[a-z0-9_-]{1,128}\.(jpg|jpeg|png|gif|webp)$/i.test(file)) return res.sendStatus(404);
    try {
        const stat = await fs.lstat(path.join(directory, file));
        if (!stat.isFile()) return res.sendStatus(404);
        res.sendFile(file, { root: directory, dotfiles: 'deny' }, err => {
            if (err && res.headersSent) return next(err);
            if (err) res.sendStatus(404);
        });
    } catch { res.sendStatus(404); }
}

module.exports = { uploadCover, saveCover, discardCover, obtenerPortada, encodeCover };
