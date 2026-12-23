const fs = require('node:fs/promises');

// Un solo escritor por ruta. Las rotaciones externas deben usar otra política.
async function regularFile(file) {
    try {
        const stat = await fs.lstat(file);
        if (!stat.isFile() || stat.nlink !== 1) throw Error('Registro no regular');
        return stat;
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return null;
    }
}

async function rotate(file, keep) {
    const names = [file];
    for (let i = 1; i <= keep; i++) names.push(file + '.mindfest-' + i + '.log');
    // Validar todos los destinos antes de mover el primero.
    const existing = await Promise.all(names.map(regularFile));
    for (let i = keep; i > 0; i--) {
        if (existing[i - 1]) await fs.rename(names[i - 1], names[i]);
    }
}

function createLogWriter(env, warn) {
    const file = env.SECURITY_LOG_FILE;
    if (!file || env.NODE_ENV === 'test') return () => {};
    let bytes = Number(env.SECURITY_LOG_MAX_BYTES || 0);
    const keep = Number(env.SECURITY_LOG_KEEP || 5);
    if (!Number.isSafeInteger(bytes) || bytes < 0 ||
        !Number.isInteger(keep) || keep < 1 || keep > 30) {
        warn('security_log_invalid_rotation');
        bytes = 0;
    }

    let tail = Promise.resolve();
    let pending = 0;
    let lastWarning = -Infinity;
    function warning(event) {
        const now = Date.now();
        if (now - lastWarning < 60000) return;
        lastWarning = now;
        warn(event);
    }
    return line => {
        // stderr ya recibió el evento. Limitar la memoria si el disco se retrasa.
        if (pending >= 1024) {
            warning('security_log_queue_full');
            return;
        }
        pending++;
        tail = tail.then(async () => {
            const record = line + '\n';
            if (bytes) {
                const current = await regularFile(file);
                if (current?.size && current.size + Buffer.byteLength(record) > bytes) {
                    await rotate(file, keep);
                }
            }
            await fs.appendFile(file, record, { mode:0o600 });
        }).catch(() => warning('security_log_write_failed')).finally(() => { pending--; });
        return tail;
    };
}

module.exports = { createLogWriter };
