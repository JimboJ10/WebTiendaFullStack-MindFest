const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { Writable } = require('node:stream');
const { once } = require('node:events');
const { report, info } = require('../services/securityMonitor');
const { setTimeout: delay } = require('node:timers/promises');

const magic = Buffer.from('MFPG01');
const headerSize = magic.length + 12;
const tagSize = 16;

function postgres(program, args) {
    const child = spawn(program, ['--no-password', ...args], {
        windowsHide:true, stdio:program === 'pg_dump' ? ['ignore','pipe','ignore'] : ['pipe','ignore','ignore']
    });
    const done = once(child,'close').then(([code]) => {
        if (code !== 0) throw Object.assign(Error(program + ' falló'), {program});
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

async function create(dir, key, source, inspect) {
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
    let dump, writing;
    try {
        if (!source) {
            const args = ['--format=custom'];
            if (process.env.BACKUP_ROLE) args.push('--role',process.env.BACKUP_ROLE);
            dump = postgres('pg_dump',args);
        }
        writing = pipeline(source || dump.child.stdout, cipher, fs.createWriteStream(temp,{flags:'a'}));
        await Promise.all([dump?.done, writing]);
        await fs.promises.appendFile(temp,cipher.getAuthTag());
        await verify(temp,key);
        if (inspect) {
            try {
                await inspect(temp, key);
            } catch (error) {
                throw Object.assign(Error('No se pudo comprobar el archivo de PostgreSQL'), {
                    event:error.code === 'ENOENT' ? 'backup_inspector_unavailable' : 'backup_inspection_failed'
                });
            }
        }
        await fs.promises.rename(temp,file);
        return file;
    } catch (err) {
        dump?.child.kill();
        await Promise.allSettled([dump?.done, writing]);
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

// Solo para copias ya verificadas. Sin --dbname, pg_restore genera SQL
// en stdout, que se descarta sin ejecutarlo ni escribirlo en disco.
async function inspectArchive(file, key) {
    const { child, done } = postgres('pg_restore', [
        '--format=custom', '--exit-on-error', '--file=-'
    ]);
    try {
        await Promise.all([done, decrypt(file, key, child.stdin)]);
    } catch (error) {
        child.stdin.destroy();
        child.kill();
        throw error;
    }
}

// La fecha UTC de creación forma parte del nombre. Copiar el archivo o
// modificar su fecha en disco no debe renovar la vigencia del respaldo.
async function checkLatest(dir, key, hours, now = Date.now(), inspect = false) {
    const limit = Number(hours || '25');
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 24 * 365) {
        return 'backup_check_config_invalid';
    }
    const pattern = /^mindfest-(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3}Z)-[a-f0-9]{8}\.dump\.enc$/;
    let latest;
    for (const entry of await fs.promises.readdir(dir, {withFileTypes:true})) {
        const match = pattern.exec(entry.name);
        if (!match || !entry.isFile()) continue;
        const iso = match[1] + ':' + match[2] + ':' + match[3] + '.' + match[4];
        const time = Date.parse(iso);
        if (!Number.isFinite(time) || new Date(time).toISOString() !== iso || time > now) {
            return 'backup_timestamp_invalid';
        }
        if (!latest || time > latest.time) latest = {time, name:entry.name};
    }
    if (!latest) return 'backup_missing';
    if (now - latest.time > limit * 3600000) return 'backup_stale';
    // No ocultar el fallo de la última copia utilizando una anterior.
    const file = path.join(dir, latest.name);
    try {
        await verify(file, key);
    } catch {
        return 'backup_verification_failed';
    }
    if (!inspect) return 'backup_check_ok';
    try {
        await inspectArchive(file,key);
        return 'backup_inspection_ok';
    } catch (error) {
        return error.code === 'ENOENT' ? 'backup_inspector_unavailable' : 'backup_inspection_failed';
    }
}

async function createWithRetry(run, wait = delay, notify = info) {
    for (let attempt = 1; ; attempt++) {
        try {
            return await run();
        } catch (error) {
            if (error.program !== 'pg_dump' || attempt >= 4) throw error;
            notify('backup_retry');
            await wait(60000);
        }
    }
}

function backupMail(file, env = process.env) {
    const values = require('dotenv').parse(fs.readFileSync(file));
    const mail = {NODE_ENV:env.NODE_ENV};
    for (const key of ['SMTP_HOST','SMTP_PORT','EMAIL_USER','EMAIL_PASS','EMAIL_FROM','SECURITY_ALERT_EMAIL']) {
        if (values[key]) mail[key] = values[key];
    }
    return mail;
}

async function main() {
    const { BACKUP_KEY_FILE, BACKUP_DIR, PGDATABASE, PGHOST, PGUSER } = process.env;
    const [mode='create', file] = process.argv.slice(2);
    const monitor = require('../services/securityMonitor');
    if (process.env.BACKUP_MAIL_FILE) {
        try {
            monitor.checkAlerts(backupMail(process.env.BACKUP_MAIL_FILE));
        } catch {
            info('alert_email_unconfigured');
        }
    } else if (mode === 'create') monitor.checkAlerts();
    const key = fs.readFileSync(BACKUP_KEY_FILE);
    if (key.length !== 32) throw Error('Clave inválida');
    if (mode === 'check-latest' || mode === 'inspect-latest') {
        const event = await checkLatest(BACKUP_DIR, key, process.env.BACKUP_MAX_AGE_HOURS,
            Date.now(), mode === 'inspect-latest');
        if (event === 'backup_check_ok' || event === 'backup_inspection_ok') require('../services/securityMonitor').info(event);
        else {
            report(event);
            process.exitCode = 1;
        }
        console.log(JSON.stringify({event,time:new Date().toISOString()}));
        return;
    }
    if (mode === 'verify') return verify(file,key);
    if (!PGDATABASE || !PGHOST || !PGUSER) throw Error('Falta configuración PostgreSQL');
    if (mode === 'restore-test') return restore(file,key);
    if (mode !== 'create') throw Error('Operación desconocida');
    const inspect = process.env.BACKUP_INSPECT === '1' ? inspectArchive : undefined;
    const run = () => create(BACKUP_DIR,key,undefined,inspect);
    const result = process.env.BACKUP_RETRY === '1' ? await createWithRetry(run) : await run();
    if (inspect) info('backup_inspection_ok');
    info('backup_verified');
    const {maintain,writeStatus} = require('./archive');
    let summary;
    try {
        summary = await maintain(result,process.env,copy => verify(copy,key));
    } catch {
        summary = {external:'failed'};
        report('backup_archive_failed');
        process.exitCode = 1;
    }
    await writeStatus(process.env.BACKUP_STATUS_FILE,result,!!inspect,summary);
    console.log(JSON.stringify({event:'backup_verified',time:new Date().toISOString(),file:path.basename(result),...summary}));
}
if (require.main === module) main().catch(error => {
    const event = ['check-latest','inspect-latest'].includes(process.argv[2]) ? 'backup_check_failed' : 'backup_failed';
    report(error?.event || event);
    process.exitCode = 1;
});
module.exports = { create, verify, checkLatest, createWithRetry, backupMail };
