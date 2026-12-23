const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createLogWriter } = require('../services/securityLog');

async function fixture(t) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(),'mindfest-log-'));
    t.after(() => fs.rm(dir, {recursive:true, force:true}));
    const file = path.join(dir,'events.log');
    const warnings = [];
    const writer = options => createLogWriter({ SECURITY_LOG_FILE:file, ...options },
        event => warnings.push(event));
    return { file, writer, warnings };
}

test('Rota por bytes UTF-8, mantiene el orden y limita los históricos tras reiniciar', async t => {
    const {file, writer, warnings} = await fixture(t);
    const lines = Array.from({length:9}, (_,i) => JSON.stringify({i,action:'Añadir'}));
    const options = { SECURITY_LOG_MAX_BYTES:String(Buffer.byteLength(lines[0]+'\n') * 2),
        SECURITY_LOG_KEEP:'2' };
    await Promise.all(lines.slice(0,4).map(writer(options)));
    await Promise.all(lines.slice(4).map(writer(options)));
    assert.equal(await fs.readFile(file,'utf8'),lines[8]+'\n');
    for (const [index, start] of [[1,6],[2,4]]) {
        assert.equal(await fs.readFile(file+'.mindfest-'+index+'.log','utf8'),
            lines.slice(start,start+2).join('\n')+'\n');
    }
    assert.equal((await fs.readdir(path.dirname(file))).length,3);
    assert.deepEqual(warnings,[]);
});

test('Sin rotación conserva el contenido y la configuración inválida no elimina datos', async t => {
    const {file, writer, warnings} = await fixture(t);
    await writer({})('primero');
    await writer({SECURITY_LOG_MAX_BYTES:'1', SECURITY_LOG_KEEP:'-1'})('segundo');
    await writer({NODE_ENV:'test'})('omitido');
    assert.equal(await fs.readFile(file,'utf8'),'primero\nsegundo\n');
    assert.deepEqual(warnings,['security_log_invalid_rotation']);
});

test('Un destino no regular no se reemplaza y la cola se recupera sin dividir eventos', async t => {
    const {file, writer, warnings} = await fixture(t);
    const archive = file+'.mindfest-1.log';
    const write = writer({SECURITY_LOG_MAX_BYTES:'1'});
    await write('registro completo');
    await fs.mkdir(archive);
    await write('fallo');
    await write('otro fallo');
    assert.deepEqual(warnings,['security_log_write_failed']);
    await fs.rmdir(archive);
    await write('recuperado');
    assert.equal(await fs.readFile(archive,'utf8'),'registro completo\n');
    assert.equal(await fs.readFile(file,'utf8'),'recuperado\n');
});

test('Si la cola se llena, avisa y vuelve a aceptar eventos cuando se vacía', async t => {
    const {file, writer, warnings} = await fixture(t);
    const write = writer({});
    await Promise.all(Array.from({length:1026}, () => write('evento')));
    assert.deepEqual(warnings,['security_log_queue_full']);
    await write('último');
    assert.equal(await fs.readFile(file,'utf8'),'evento\n'.repeat(1024)+'último\n');
});
