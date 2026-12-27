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

test('La inspección ocurre antes de publicar y conserva la copia anterior si falla', async t => {
    const {dir,key,file} = await fixture(t);
    for (const [code,event] of [['ENOENT','backup_inspector_unavailable'],['EPIPE','backup_inspection_failed']]) {
        await assert.rejects(create(dir,key,Readable.from(['datos']),async () => {
            throw Object.assign(Error(),{code});
        }), {event});
        assert.deepEqual(await fs.readdir(dir),[path.basename(file)]);
    }
    let inspected;
    const next = await create(dir,key,Readable.from(['datos']),async temp => {
        inspected = temp;
        await require('../scripts/backup').verify(temp,key);
    });
    assert.equal(inspected,next+'.partial');
    assert.equal(await checkLatest(dir,key),'backup_check_ok');
});

test('El correo del respaldo solo importa los campos SMTP sin alterar el entorno', async t => {
    const {dir} = await fixture(t);
    const file = path.join(dir,'mail.env');
    await fs.writeFile(file,'EMAIL_USER=test@example.org\nEMAIL_PASS=demo\nDB_PASSWORD=no\nNODE_ENV=production\n');
    const before = process.env.EMAIL_PASS;
    const mail = require('../scripts/backup').backupMail(file,{NODE_ENV:'test'});
    assert.deepEqual(mail,{EMAIL_USER:'test@example.org', EMAIL_PASS:'demo', NODE_ENV:'test'});
    assert.equal(process.env.EMAIL_PASS,before);
});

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

test('La inspección verifica primero el cifrado y avisa si falta pg_restore', async t => {
    const {dir,key,file} = await fixture(t);
    const keyFile = path.join(dir,'synthetic.key');
    await fs.writeFile(keyFile,key);
    const inspect = () => spawnSync(process.execPath,[require.resolve('../scripts/backup'),'inspect-latest'],{
        windowsHide:true, encoding:'utf8', timeout:15000,
        env:{NODE_ENV:'test', BACKUP_DIR:dir, BACKUP_KEY_FILE:keyFile, PATH:dir}
    });
    const missing = inspect();
    assert.equal(missing.status,1,missing.stderr);
    assert.equal(JSON.parse(missing.stdout).event,'backup_inspector_unavailable');
    assert.equal(JSON.parse(missing.stderr).alert,true);
    assert.ok(!(missing.stderr+missing.stdout).includes(path.basename(dir)));
    await fs.truncate(file,10);
    const invalid = inspect();
    assert.equal(invalid.status,1);
    assert.equal(JSON.parse(invalid.stdout).event,'backup_verification_failed');
});

test('Una copia cifrada válida con datos ajenos a pg_dump falla la inspección', {
    skip:spawnSync('pg_restore',['--version'],{windowsHide:true}).status !== 0
}, async t => {
    const {dir,key} = await fixture(t);
    assert.equal(await checkLatest(dir,key),'backup_check_ok');
    assert.equal(await checkLatest(dir,key,'25',Date.now(),true),'backup_inspection_failed');
    assert.equal((await fs.readdir(dir)).length,1);
});

test('Windows verifica sin datos de PostgreSQL y devuelve error si falta la copia',
    {skip:process.platform !== 'win32'}, async t => {
        const {dir,key,file} = await fixture(t);
        const config = path.join(dir,'configuración de prueba.json');
        const keyFile = path.join(dir,'prueba.key');
        await fs.writeFile(keyFile,key);
        await fs.writeFile(config,JSON.stringify({
            node:process.execPath, directory:dir, key:keyFile
        }));
        const shell = path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
        const run = scenario => {
            const result = spawnSync(shell,['-NoProfile','-NonInteractive','-File',
                path.resolve(__dirname,'../scripts/backup-local.ps1'),'-Config',config,'-Mode','check-latest'],{
                windowsHide:true, encoding:'utf8', timeout:45000,
                env:{SystemRoot:process.env.SystemRoot, WINDIR:process.env.SystemRoot,
                    Path:path.dirname(shell)+';'+path.join(process.env.SystemRoot,'System32'),
                    PATHEXT:'.EXE;.COM;.BAT;.CMD', TEMP:os.tmpdir(), TMP:os.tmpdir(), NODE_ENV:'test'}
            });
            t.diagnostic(`PowerShell ${scenario} = ${result.error?.code ?? result.status}`);
            assert.ifError(result.error);
            return result;
        };
        const ok = run('con copia');
        assert.equal(ok.status,0,ok.stderr);
        assert.match(ok.stdout,/backup_check_ok/);
        await fs.unlink(file);
        const missing = run('sin copia');
        assert.equal(missing.status,1,missing.stderr);
        assert.match(missing.stdout,/backup_missing/);
        const log = await fs.readFile(path.join(dir,'backup.log'),'utf8');
        assert.match(log,/backup_check_ok/);
        assert.match(log,/backup_missing/);
        assert.ok(!log.includes(path.basename(dir)));
    });
