const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { validateRestore } = require('../scripts/validate-restore');
const database = 'restore_0123456789abcdef';

test('Rechaza bases ordinarias y nombres incompletos antes de consultar', async () => {
    let calls = 0;
    const client = { query() { calls++; } };
    for (const name of ['prueba','postgres','restore_','qa789_123','',undefined]) {
        await assert.rejects(validateRestore(client,name), /base de ensayo/);
    }
    assert.equal(calls,0);
    const result = spawnSync(process.execPath,[require.resolve('../scripts/validate-restore')],{
        env:{NODE_ENV:'test',PGDATABASE:'privada'},encoding:'utf8',windowsHide:true
    });
    assert.equal(result.status,1);
    assert.equal(JSON.parse(result.stderr).event,'restore_validation_failed');
    assert.ok(!result.stderr.includes('privada'));
});

function fixture(db, ro, result, apiResult) {
    const calls = [];
    return { calls, async query(sql) {
        calls.push(sql);
        if (sql.startsWith('SELECT current_database() AS db')) return {rows:[{db,ro}]};
        if (sql.includes('pg_trigger')) return result();
        if (sql.includes('api_cuenta')) return apiResult();
    }};
}

test('Comprueba la base real y el modo de lectura antes de validar el catálogo', async () => {
    for (const [db,ro] of [['otra','on'],[database,'off']]) {
        const client = fixture(db,ro);
        await assert.rejects(validateRestore(client,database),/Destino inesperado/);
        assert.match(client.calls[0],/READ ONLY/);
        assert.equal(client.calls.at(-1),'ROLLBACK');
        assert.ok(!client.calls.some(sql => sql.includes('pg_trigger')));
    }
});

test('Informa solo de controles fallidos o ausentes y revierte incluso ante errores', async () => {
    const client = fixture(database,'on',() => ({rows:[{
        roles:true, permisos:false, auditoria:true, inventario:true, segundo_factor:null, detalle:'privado'
    }]}));
    assert.deepEqual(await validateRestore(client,database),['permisos','segundo_factor','pagos']);
    assert.equal(client.calls.at(-1),'ROLLBACK');
    const broken = fixture(database,'on',() => { throw Error('Error de prueba'); });
    await assert.rejects(validateRestore(broken,database),/Error de prueba/);
    assert.equal(broken.calls.at(-1),'ROLLBACK');
});

test('La opción de la API conserva los controles anteriores y rechaza resultados incompletos', async () => {
    const base = () => ({rows:[{roles:true, permisos:true, auditoria:true,
        inventario:false, segundo_factor:true, pagos:true}]});
    const api = () => ({rows:[{api_cuenta:true, api_restricciones:false,
        api_auditoria:null, detalle:'privado'}]});
    const client = fixture(database,'on',base,api);
    assert.deepEqual(await validateRestore(client,database,{asApi:true}),
        ['inventario','api_restricciones','api_auditoria','api_operaciones']);
    assert.equal(client.calls.at(-1),'ROLLBACK');
    assert.equal(client.calls.filter(sql => sql.includes('api_cuenta')).length,1);
    const basic = fixture(database,'on',base);
    assert.deepEqual(await validateRestore(basic,database),['inventario']);
    assert.ok(!basic.calls.some(sql => sql.includes('api_cuenta')));
});

test('Si falla la consulta de permisos de la API, se cierra la transacción', async () => {
    const client = fixture(database,'on',() => ({rows:[]}),() => { throw Error('Error de catálogo'); });
    await assert.rejects(validateRestore(client,database,{asApi:true}),/Error de catálogo/);
    assert.equal(client.calls.at(-1),'ROLLBACK');
});

test('PostgreSQL valida los controles en la copia aislada', {skip:!process.env.QA_CHECKOUT_DB}, async t => {
    const db = process.env.QA_CHECKOUT_DB;
    assert.match(db,/^qa789_\d{8}_\d{6}$/);
    process.env.DB_DATABASE = db;
    const pool = require('../db/pool');
    t.after(() => pool.end());
    assert.equal(pool.options.host,'127.0.0.1');
    assert.equal(String(pool.options.port),db==='qa789_20000101_000000' ? '55433' : '55432');
    const client = await pool.connect();
    try {
        assert.deepEqual(await validateRestore(client,db),[]);
        assert.deepEqual(await validateRestore(client,db,{asApi:true}),[]);
    } finally { client.release(); }
});
