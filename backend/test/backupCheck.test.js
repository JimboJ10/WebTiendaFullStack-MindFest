const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const { Readable } = require('node:stream');
const { spawnSync } = require('node:child_process');
const { create, checkLatest } = require('../scripts/backup');

async function fixture(t) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(),'mf-check-'));
    t.after(() => fs.rm(dir,{recursive:true,force:true}));
    const key = randomBytes(32);
    const file = await create(dir,key,Readable.from(['copia sintética']));
    return { dir, key, file };
}

test('El monitor usa la fecha del nombre y respeta el límite configurable', async t => {
    const {dir,key,file} = await fixture(t);
    const name = 'mindfest-2026-01-01T00-00-00-000Z-01234567.dump.enc';
    await fs.rename(file,path.join(dir,name));
    const now = Date.parse('2026-01-02T01:00:00Z');
    assert.equal(await checkLatest(dir,key,undefined,now),'backup_check_ok');
    assert.equal(await checkLatest(dir,key,undefined,now+1),'backup_stale');
    assert.equal(await checkLatest(dir,key,'12',now),'backup_stale');
    assert.equal(await checkLatest(dir,key,'0',now),'backup_check_config_invalid');
    assert.equal(await checkLatest(dir,key,'26',now-27*3600000),'backup_timestamp_invalid');
});

test('No acepta archivos parciales ni sustituye la última copia dañada por otra', async t => {
    const {dir,key,file} = await fixture(t);
    await fs.rename(file,file+'.partial');
    assert.equal(await checkLatest(dir,key),'backup_missing');
    await fs.rename(file+'.partial',file);
    assert.equal(await checkLatest(dir,randomBytes(32)),'backup_verification_failed');
    await fs.copyFile(file,path.join(dir,'mindfest-2000-01-01T00-00-00-000Z-12345678.dump.enc'));
    await fs.truncate(file,10);
    assert.equal(await checkLatest(dir,key),'backup_verification_failed');
});

test('La CLI devuelve un código de salida y alerta sin revelar rutas ni necesitar PostgreSQL', async t => {
    const {dir,key,file} = await fixture(t);
    const keyFile = path.join(dir,'synthetic.key');
    await fs.writeFile(keyFile,key);
    const run = () => spawnSync(process.execPath,[require.resolve('../scripts/backup'),'check-latest'],{
        encoding:'utf8', env:{ NODE_ENV:'test', BACKUP_DIR:dir, BACKUP_KEY_FILE:keyFile }
    });
    const ok = run();
    assert.equal(ok.status,0);
    assert.equal(JSON.parse(ok.stdout).event,'backup_check_ok');
    await fs.unlink(file);
    const failed = run();
    assert.equal(failed.status,1);
    assert.equal(JSON.parse(failed.stderr).alert,true);
    assert.equal(JSON.parse(failed.stdout).event,'backup_missing');
    assert.ok(!(failed.stdout+failed.stderr).includes(path.basename(dir)));
    await fs.unlink(keyFile);
    assert.equal(JSON.parse(run().stderr).event,'backup_check_failed');
});
