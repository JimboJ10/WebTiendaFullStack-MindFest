const { Client } = require('pg');
const fs = require('node:fs/promises');
const path = require('node:path');
const { info, report } = require('../services/securityMonitor');

const checks = ['roles','permisos','auditoria','inventario','segundo_factor','pagos'];

function checkTarget(database) {
    if (typeof database !== 'string' || !/^(restore_[a-f0-9]{16}|qa789_\d{8}_\d{6})$/.test(database)) {
        throw Error('Se requiere una base de ensayo');
    }
}

async function validateRestore(client, database) {
    checkTarget(database);
    const sql = await fs.readFile(path.join(__dirname,'../db/validate-restore.sql'),'utf8');
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    try {
        await client.query("SET LOCAL search_path = pg_catalog; SET LOCAL statement_timeout = '10s'");
        const { rows } = await client.query("SELECT current_database() AS db, current_setting('transaction_read_only') AS ro");
        if (rows[0]?.db !== database || rows[0].ro !== 'on') throw Error('Destino inesperado');
        const result = await client.query(sql);
        return checks.filter(name => result.rows[0]?.[name] !== true);
    } finally {
        await client.query('ROLLBACK');
    }
}

async function main() {
    const { PGHOST, PGUSER, PGDATABASE } = process.env;
    checkTarget(PGDATABASE);
    if (!PGHOST || !PGUSER) throw Error('Falta configuración de conexión');
    const client = new Client({database:PGDATABASE, connectionTimeoutMillis:5000});
    try {
        await client.connect();
        const failed = await validateRestore(client,PGDATABASE);
        if (failed.length) {
            console.log(JSON.stringify({failed}));
            throw Error('Controles pendientes');
        }
        info('restore_validation_ok');
    } finally {
        await client.end();
    }
}

if (require.main === module) main().catch(() => {
    report('restore_validation_failed');
    process.exitCode = 1;
});

module.exports = { validateRestore };
