const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const {Readable} = require('node:stream');
process.env.NODE_ENV='test';
const {create,verify} = require('../scripts/backup');
const {candidates,replicate,maintain,writeStatus} = require('../scripts/archive');
const {usage,sample,backupStatus,warnings,dashboard} = require('../services/operations');
const monitor = require('../services/securityMonitor');

async function fixture(t) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(),'mf-panel-'));
    t.after(()=>fs.rm(dir,{recursive:true,force:true}));
    const dest = path.join(dir,'second');
    await fs.mkdir(dest);
    const key = randomBytes(32);
    const file = await create(dir,key,Readable.from(['datos sintéticos']));
    return {dir,dest,file,check:f=>verify(f,key)};
}

test('La réplica conserva el cifrado y no sobrescribe archivos ni publica copias inválidas',async t=>{
    const {dir,dest,file,check} = await fixture(t);
    await assert.rejects(replicate(file,dir,check));
    await assert.rejects(replicate(file,dest,f=>verify(f,randomBytes(32))));
    assert.deepEqual(await fs.readdir(dest),[]);
    await replicate(file,dest,check);
    await assert.rejects(replicate(file,dest,check));
    const copy = path.join(dest,path.basename(file));
    assert.deepEqual(await fs.readFile(file),await fs.readFile(copy));
    await check(copy);
});

test('Retención conserva recientes, semanas y meses, omite nombres ajenos y fechas futuras',()=>{
    const names = Array.from({length:430},(_,i)=>'mindfest-'+new Date(Date.UTC(2024,0,1+i)).toISOString().replace(/[:.]/g,'-')+'-aaaaaaaa.dump.enc');
    const expired = candidates([...names,'otro.dump.enc'],Date.UTC(2025,0,31));
    assert.ok(expired.includes(names[0]));
    assert.ok(!expired.includes(names[365]));
    assert.ok(!expired.includes(names[390]));
    assert.ok(!expired.includes(names[429]));
    assert.ok(!expired.includes('otro.dump.enc'));
});

test('La limpieza exige activación y réplica idéntica de cada copia antigua',async t=>{
    const {dir,dest,file,check} = await fixture(t);
    const old = path.join(dir,'mindfest-2001-01-01T00-00-00-000Z-12345678.dump.enc');
    const other = old.replace('01T','02T');
    const keep = old.replace('01T','03T');
    for (const name of [old,other,keep]) await fs.copyFile(file,name);
    assert.equal((await maintain(file,{},check)).removed,0);
    await assert.rejects(maintain(file,{BACKUP_PRUNE:'1'},check));
    await replicate(old,dest,check);
    await fs.writeFile(path.join(dest,path.basename(other)),'dañado');
    const result = await maintain(file,{BACKUP_EXTERNAL_DIR:dest,BACKUP_PRUNE:'1'},check);
    assert.equal(result.removed,1);
    await assert.rejects(fs.stat(old),{code:'ENOENT'});
    for (const name of [other,keep,file,path.join(dest,path.basename(old))]) await check(name);
});

test('El estado conserva la fecha original y no revela rutas ni claves',async t=>{
    const {dir,file} = await fixture(t);
    const target = path.join(dir,'status.json');
    const now = Date.now();
    assert.equal((await backupStatus(target,now)).state,'missing');
    await writeStatus(target,file,true,{external:'verified',candidates:2,removed:0});
    const status = await backupStatus(target,now);
    assert.equal(status.state,'ok');
    assert.equal(status.external,'verified');
    assert.equal((await backupStatus(target,now+26*3600000)).state,'stale');
    assert.equal((await backupStatus(target,now-3600000)).state,'invalid');
    assert.ok(!(await fs.readFile(target,'utf8')).includes(path.basename(file)));
    await fs.writeFile(target,'broken');
    assert.equal((await backupStatus(target,now)).state,'invalid');
});

test('Se distinguen avisos de respaldo y recursos, sin alertas por un pico aislado',async ()=>{
    const events = [], evaluate = warnings(e=>events.push(e));
    assert.equal(usage(10,100),90);
    assert.equal(usage(0,0),null);
    const data = await sample({query:async()=>{throw Error('private');}},{ping:async()=> 'PONG'},{});
    assert.equal(data.postgres,false);
    assert.equal(data.redis,true);
    Object.assign(data,{disk:90,memory:95,backup:{state:'stale'}});
    evaluate(data,0);
    assert.deepEqual(events,['backup_stale']);
    evaluate(data,60000);
    evaluate(data,120000);
    assert.deepEqual(events,['backup_stale','disk_high','memory_high','postgres_probe_failed']);
    assert.ok(!JSON.stringify(data).includes('private'));
});

test('El panel conserva como máximo cien eventos y prohíbe caché',t=>{
    t.mock.method(console,'error',()=>{});
    for(let i=0;i<102;i++) monitor.info('redis_ready');
    let result;
    dashboard({}, {setHeader:(key,value)=>assert.equal(value,'private, no-store'),json:value=>{result=value;}});
    assert.equal(result.events.length,100);
    assert.equal(result.events[0].title,'Redis conectado');
    assert.ok(!JSON.stringify(result).includes('requestId'));
});

test('Los avisos de cuenta se registran sin el destinatario ni el contenido del mensaje',t=>{
    t.mock.method(console,'error',()=>{});
    require('../services/securityNotice')({email:'private@example.test'},'privado','password_changed');
    const entry = monitor.recentEvents()[0];
    assert.equal(entry.title,'Contraseña actualizada');
    assert.doesNotMatch(JSON.stringify(entry),/private|privado/);
});
