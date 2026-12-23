const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');

test('Una sesión continúa en otro proceso y el cierre se conserva tras reiniciar', {
    skip: !process.env.TEST_REDIS_URL, timeout: 30000
}, () => {
    const env = {
        ...process.env,
        NODE_ENV:'test', JWT_SECRET:randomBytes(32).toString('hex'),
        MFA_ENCRYPTION_KEY:randomBytes(32).toString('hex'),
        QA_REDIS_URL:process.env.TEST_REDIS_URL,
        QA_REDIS_NAMESPACE:randomBytes(16).toString('hex'),
        FRONTEND_URL:'http://localhost:4400', ADMIN_FRONTEND_URL:'http://localhost:4300'
    };
    function run(mode, cookie = '') {
        const result = spawnSync(process.execPath, ['-e', `(${client.toString()})()`], {
            cwd:require('node:path').resolve(__dirname,'..'), encoding:'utf8',
            env:{...env,MODE:mode}, input:cookie, timeout:8000, windowsHide:true
        });
        assert.equal(result.status,0, 'Proceso de prueba: ' + mode);
        return result.stdout;
    }
    const cookie = run('start');
    assert.ok(cookie.startsWith('mf_tienda_session='));
    assert.equal(run('logout',cookie),'active');
    assert.equal(run('check',cookie),'closed');
});

async function client() {
    const auth = require('./middlewares/session');
    const account = {usuarioid:77, rol:'Cliente'};
    require('./db/pool').query = async () => ({ rows:[account] });
    const req = {audience:'tienda',headers:{
        origin:process.env.FRONTEND_URL, cookie:require('node:fs').readFileSync(0,'utf8')
    }};
    await auth.shared.connect();
    try {
        if (process.env.MODE === 'start') {
            await auth.start(req, {
                cookie(name,value) { process.stdout.write(name+'='+value); }, json() {}
            },account);
        } else {
            const session = await auth.current(req);
            process.stdout.write(session?.user.id === 77 ? 'active' : 'closed');
            if (process.env.MODE === 'logout') {
                await auth.logout(req,{clearCookie(){},sendStatus(){}}, err=>{throw err;});
            }
        }
    } finally { auth.shared.close(); }
}
