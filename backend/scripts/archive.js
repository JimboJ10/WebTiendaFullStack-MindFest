const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

const day = 86400000;
function timestamp(name) {
    const match = /^mindfest-(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)-(\d{3}Z)-[a-f0-9]{8}\.dump\.enc$/.exec(name);
    if (!match) return null;
    const iso = match[1]+':'+match[2]+':'+match[3]+'.'+match[4];
    const time = Date.parse(iso);
    return Number.isFinite(time) && new Date(time).toISOString() === iso ? time : null;
}

// Conservar todas las copias recientes y la última de cada periodo UTC.
function candidates(names, now = Date.now()) {
    const weeks = new Set(), months = new Set(), expired = [];
    const files = names.map(name => ({name,time:timestamp(name)}))
        .filter(f => f.time !== null && f.time <= now).sort((a,b) => b.time-a.time);
    for (const {name,time} of files) {
        const week = Math.floor((time/day+3)/7);
        const month = new Date(time).toISOString().slice(0,7);
        const keep = now-time < 7*day || (weeks.size < 4 && !weeks.has(week)) ||
            (months.size < 12 && !months.has(month));
        weeks.add(week);
        months.add(month);
        if (!keep) expired.push(name);
    }
    return expired;
}

async function regular(file) {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.nlink !== 1) throw Error('Archivo no regular');
}

async function replicate(file, destination, verify) {
    if (!path.isAbsolute(destination) || timestamp(path.basename(file)) === null) throw Error('Destino inválido');
    const dir = await fs.realpath(destination);
    if (dir === await fs.realpath(path.dirname(file))) throw Error('Se requiere otro directorio');
    await regular(file);
    const target = path.join(dir,path.basename(file));
    const temp = target+'.'+randomUUID()+'.partial';
    await fs.copyFile(file,temp,fs.constants.COPYFILE_EXCL);
    try {
        await verify(temp);
        // Crear sin sustituir ninguna copia preexistente.
        await fs.link(temp,target);
    } finally { await fs.unlink(temp); }
    await regular(target);
    await verify(target);
}

async function maintain(file, env, verify) {
    const dir = path.dirname(file);
    const destination = env.BACKUP_EXTERNAL_DIR;
    const expired = candidates((await fs.readdir(dir,{withFileTypes:true})).filter(e => e.isFile()).map(e=>e.name));
    let external = 'off';
    if (destination) {
        await replicate(file,destination,verify);
        external = 'verified';
    }
    let removed = 0;
    if (env.BACKUP_PRUNE === '1') {
        if (!destination) throw Error('Falta la copia externa');
        for (const name of expired) {
            const local = path.join(dir,name);
            const remote = path.join(destination,name);
            if (local === file) continue;
            try {
                await regular(remote);
                await verify(remote);
                await regular(local);
                await verify(local);
                if (!(await identical(local,remote))) continue;
            } catch { continue; }
            await fs.unlink(local);
            removed++;
        }
    }
    return {external, candidates:expired.length, removed};
}

async function identical(a,b) {
    const {createHash} = require('node:crypto');
    const digest = async file => {
        const hash = createHash('sha256');
        for await (const chunk of require('node:fs').createReadStream(file)) hash.update(chunk);
        return hash.digest();
    };
    return (await digest(a)).equals(await digest(b));
}

async function writeStatus(target, file, inspected, result) {
    if (!target) return;
    const temp = target+'.'+randomUUID()+'.tmp';
    const time = timestamp(path.basename(file));
    if (time === null) throw Error('Fecha inválida');
    const data = {time:new Date(time).toISOString(),inspected,...result};
    await fs.writeFile(temp,JSON.stringify(data),{flag:'wx',mode:0o600});
    try { await fs.rename(temp,target); }
    catch (error) { await fs.unlink(temp); throw error; }
}

module.exports = {timestamp,candidates,replicate,maintain,writeStatus};
