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

function fixture(db, ro, result) {
    const calls = [];
    return { calls, async query(sql) {
        calls.push(sql);
        if (sql.includes('current_database()')) return {rows:[{db,ro}]};
        if (sql.includes('pg_trigger')) return result();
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

test('PostgreSQL valida los controles en la copia aislada', {skip:!process.env.QA_CHECKOUT_DB}, async t => {
    const db = process.env.QA_CHECKOUT_DB;
    assert.match(db,/^qa789_\d{8}_\d{6}$/);
    process.env.DB_DATABASE = db;
    const pool = require('../db/pool');
    t.after(() => pool.end());
    assert.equal(pool.options.host,'127.0.0.1');
    assert.equal(String(pool.options.port),'55432');
    const client = await pool.connect();
    try {
        assert.deepEqual(await validateRestore(client,db),[]);
    } finally { client.release(); }
});
