const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { Writable } = require('node:stream');
const { once } = require('node:events');
const { report } = require('../services/securityMonitor');

const magic = Buffer.from('MFPG01');
const headerSize = magic.length + 12;
const tagSize = 16;

function postgres(program, args) {
    const child = spawn(program, ['--no-password', ...args], {
        windowsHide:true, stdio:program === 'pg_dump' ? ['ignore','pipe','ignore'] : ['pipe','ignore','ignore']
    });
    const done = once(child,'close').then(([code]) => {
        if (code !== 0) throw Error(program + ' falló');
    });
    return { child, done };
}

async function decrypt(file, key, dest) {
    const handle = await fs.promises.open(file, 'r');
    try {
        const {size} = await handle.stat();
        const header = Buffer.alloc(headerSize);
        const tag = Buffer.alloc(tagSize);
        if (size <= headerSize + tagSize) throw Error('Respaldo incompleto');
        await handle.read(header, 0, headerSize, 0);
        await handle.read(tag, 0, tagSize, size - tagSize);
        if (!header.subarray(0,magic.length).equals(magic)) throw Error('Formato desconocido');
        const cipher = crypto.createDecipheriv('aes-256-gcm', key, header.subarray(magic.length));
        cipher.setAAD(header);
        cipher.setAuthTag(tag);
        await pipeline(handle.createReadStream({start:headerSize, end:size-tagSize-1}), cipher, dest);
    } finally { await handle.close(); }
}

function verify(file, key) {
    return decrypt(file, key, new Writable({write(chunk, encoding, done) { done(); }}));
}

async function create(dir, key, source) {
    const name = 'mindfest-' + new Date().toISOString().replace(/[:.]/g,'-') + '-' +
        crypto.randomBytes(4).toString('hex') + '.dump.enc';
    const file = path.join(dir, name);
    const temp = file + '.partial';
    const iv = crypto.randomBytes(12);
    const header = Buffer.concat([magic,iv]);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(header);
    await fs.promises.mkdir(dir, {recursive:true, mode:0o700});
    await fs.promises.writeFile(temp, header, {flag:'wx', mode:0o600});
    let dump;
    try {
        if (!source) {
            const args = ['--format=custom'];
            if (process.env.BACKUP_ROLE) args.push('--role',process.env.BACKUP_ROLE);
            dump = postgres('pg_dump',args);
        }
        await Promise.all([dump?.done, pipeline(source || dump.child.stdout, cipher,
            fs.createWriteStream(temp,{flags:'a'}))]);
        await fs.promises.appendFile(temp,cipher.getAuthTag());
        await verify(temp,key);
        await fs.promises.rename(temp,file);
        return file;
    } catch (err) {
        dump?.child.kill();
        await fs.promises.unlink(temp).catch(()=>{});
        throw err;
    }
}

// Una restauración de ensayo solo admite una base nueva, creada aquí.
async function restore(file, key) {
    await verify(file,key);
    const db = 'restore_' + crypto.randomBytes(8).toString('hex');
    await postgres('createdb',['--template=template0',db]).done;
    console.log('Base de ensayo:',db);
    const restore = postgres('pg_restore',['--exit-on-error','--single-transaction','--dbname',db]);
    await Promise.all([restore.done, decrypt(file,key,restore.child.stdin)]);
}

async function main() {
    const { BACKUP_KEY_FILE, BACKUP_DIR, PGDATABASE, PGHOST, PGUSER } = process.env;
    const [mode='create', file] = process.argv.slice(2);
    const key = fs.readFileSync(BACKUP_KEY_FILE);
    if (key.length !== 32) throw Error('Clave inválida');
    if (mode === 'verify') return verify(file,key);
    if (!PGDATABASE || !PGHOST || !PGUSER) throw Error('Falta configuración PostgreSQL');
    if (mode === 'restore-test') return restore(file,key);
    if (mode !== 'create') throw Error('Operación desconocida');
    const result = await create(BACKUP_DIR,key);
    require('../services/securityMonitor').info('backup_verified');
    console.log(JSON.stringify({event:'backup_verified',time:new Date().toISOString(),file:path.basename(result)}));
}
if (require.main === module) main().catch(() => {
    report('backup_failed');
    process.exitCode = 1;
});
module.exports = { create, verify };
