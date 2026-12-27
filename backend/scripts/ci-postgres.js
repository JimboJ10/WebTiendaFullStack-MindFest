// Ejecutar desde backend. No se reutilizan credenciales ni bases del entorno.
const {execFileSync, spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {randomBytes} = require('node:crypto');
const {setTimeout: wait} = require('node:timers/promises');
const {Client} = require('pg');
const database = 'qa789_20000101_000000';
const password = randomBytes(24).toString('hex');
const apiPassword = randomBytes(24).toString('hex');
const host = '127.0.0.1', port = 55433;
const image = 'postgres:16@sha256:f1c3376c26f2609ab9f29f71f824103fe2fcd8ee0346485cb6122a4f93df6f94';
const docker = (...args) => execFileSync('docker',args,{
    encoding:'utf8', windowsHide:true, env:{...process.env,POSTGRES_PASSWORD:password}
}).trim();

async function main() {
    const id = docker('run','-d','--rm','--tmpfs','/var/lib/postgresql/data',
        '-p',host+':'+port+':5432','-e','POSTGRES_PASSWORD','-e','POSTGRES_DB='+database,image);
    try {
        let client;
        for (let attempt=0; attempt<60; attempt++) {
            client = new Client({host,port,database,user:'postgres',password,ssl:false,connectionTimeoutMillis:2000});
            try { await client.connect(); break; }
            catch (error) {
                await client.end().catch(()=>{});
                if (attempt===59) throw error;
                await wait(500);
            }
        }
        try {
            for (const file of ['test/fixtures/base','db/security','db/checkout','db/identity','db/role-sequence']) {
                await client.query(readFileSync(file+'.sql','utf8'));
            }
            await client.query("CREATE ROLE ci_api LOGIN IN ROLE mindfest_app PASSWORD '"+apiPassword+"'");
        } finally { await client.end(); }
        const result = spawnSync(process.execPath,['--test','--test-reporter=tap','--test-concurrency=1',
            'test/checkout.test.js','test/validateRestore.test.js'],{
            encoding:'utf8',windowsHide:true,timeout:90000,
            env:{...process.env, NODE_ENV:'test',QA_CHECKOUT_DB:database,DB_HOST:host,DB_PORT:String(port),
                JWT_SECRET:randomBytes(32).toString('hex'),
                DB_DATABASE:database,DB_USER:'ci_api',DB_PASSWORD:apiPassword,DB_SSL:'false'}
        });
        process.stdout.write(result.stdout || '');
        if (result.status !== 0 || !/^# skipped 0\s*$/m.test(result.stdout) ||
            !/^ok \d+ - PostgreSQL:/m.test(result.stdout) || !/^ok \d+ - PostgreSQL valida/m.test(result.stdout))
            throw Error('Pruebas PostgreSQL fallidas o incompletas');
    } finally { docker('stop','-t','3',id); }
}
main().catch(error => {console.error(error.message); process.exitCode=1;});
