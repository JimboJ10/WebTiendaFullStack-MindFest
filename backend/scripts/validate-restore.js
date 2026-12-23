const { Client } = require('pg');
const fs = require('node:fs/promises');
const path = require('node:path');
const { info, report } = require('../services/securityMonitor');

const checks = ['roles','permisos','auditoria','inventario','segundo_factor','pagos'];
const apiChecks = ['api_cuenta','api_restricciones','api_auditoria','api_operaciones'];

function checkTarget(database) {
    if (typeof database !== 'string' || !/^(restore_[a-f0-9]{16}|qa789_\d{8}_\d{6})$/.test(database)) {
        throw Error('Se requiere una base de ensayo');
    }
}

async function validateRestore(client, database, {asApi = false} = {}) {
    checkTarget(database);
    const sql = await fs.readFile(path.join(__dirname,'../db/validate-restore.sql'),'utf8');
    const apiSql = asApi && await fs.readFile(path.join(__dirname,'../db/validate-api-access.sql'),'utf8');
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    try {
        await client.query("SET LOCAL search_path = pg_catalog; SET LOCAL statement_timeout = '10s'");
        const { rows } = await client.query("SELECT current_database() AS db, current_setting('transaction_read_only') AS ro");
        if (rows[0]?.db !== database || rows[0].ro !== 'on') throw Error('Destino inesperado');
        const result = await client.query(sql);
        const failed = checks.filter(name => result.rows[0]?.[name] !== true);
        if (asApi) {
            const api = await client.query(apiSql);
            failed.push(...apiChecks.filter(name => api.rows[0]?.[name] !== true));
        }
        return failed;
    } finally {
        await client.query('ROLLBACK');
    }
}

async function main() {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 1 || args[0] !== '--as-api')) throw Error('Opción desconocida');
    const asApi = args.length === 1;
    const { PGHOST, PGUSER, PGDATABASE } = process.env;
    checkTarget(PGDATABASE);
    if (!PGHOST || !PGUSER) throw Error('Falta configuración de conexión');
    const client = new Client({database:PGDATABASE, connectionTimeoutMillis:5000});
    try {
        await client.connect();
        const failed = await validateRestore(client,PGDATABASE,{asApi});
        if (failed.length) {
            console.log(JSON.stringify({failed}));
            throw Error('Controles pendientes');
        }
        info(asApi ? 'restore_api_validation_ok' : 'restore_validation_ok');
    } finally {
        await client.end();
    }
}

if (require.main === module) main().catch(() => {
    report('restore_validation_failed');
    process.exitCode = 1;
});

module.exports = { validateRestore };
