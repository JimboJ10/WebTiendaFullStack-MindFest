const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once, EventEmitter } = require('node:events');
const sharedState = require('../services/sharedState');
const { monitor, observe } = require('../services/securityMonitor');
const { create, verify } = require('../scripts/backup');
const { Readable } = require('node:stream');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

test('Una desconexión administrativa no se registra como un éxito ni se duplica', t => {
    const events = [];
    t.mock.method(console, 'error', line => events.push(JSON.parse(line)));
    for (const audience of ['admin','tienda']) {
        const req = { audience };
        const res = Object.assign(new EventEmitter(), { setHeader() {}, statusCode:200 });
        observe(req,res,() => {});
        if (audience === 'admin') req.adminTrace = { stage:'execution', action:'Editar rol' };
        res.emit('close');
        res.emit('finish');
    }
    assert.equal(events.length,1);
    assert.equal(events[0].interrupted,true);
    assert.equal(events[0].status,null);
});

test('El respaldo se verifica antes de publicarse y rechaza archivos incompletos', async t => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(),'mindfest-'));
    const key = randomBytes(32);
    const file = await create(dir, key, Readable.from(['datos de prueba']));
    t.after(async () => {
        await fs.unlink(file);
        await fs.rmdir(dir);
    });
    await verify(file,key);
    assert.deepEqual(await fs.readdir(dir),[path.basename(file)]);
    await fs.truncate(file, (await fs.stat(file)).size - 1);
    await assert.rejects(verify(file,key));
});

test('Alertas agregadas y sin datos de la solicitud', async () => {
    const events = [], alerts = [];
    let now = 0;
    const record = monitor(e => events.push(e), e => alerts.push(e), () => now);
    for (let i=0;i<20;i++) record('denied', 10);
    now += 60001;
    record('denied', 10);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(events.map(e=>e.count), [1,10,1]);
    assert.equal(alerts.length, 1);
    assert.deepEqual(Object.keys(alerts[0]), ['time','service','event','count','alert']);
});

test('Redis comparte cuotas, conserva sesiones y propaga la revocación', {
    skip: !process.env.TEST_REDIS_URL, timeout: 20000
}, async t => {
    process.env.MFA_ENCRYPTION_KEY = randomBytes(32).toString('hex');
    const namespace = 'qa-' + randomBytes(16).toString('hex');
    const events = new EventEmitter();
    const create = () => {
        const state = sharedState(process.env.TEST_REDIS_URL, namespace, id => events.emit('closed',id));
        t.after(() => state.close());
        return state;
    };
    const first = create(), second = create();
    await Promise.all([first.connect(), second.connect()]);
    assert.equal(await first.ping(),'PONG');
    const attempts = await Promise.all(Array.from({length:20}, (_,i) =>
        (i%2 ? first : second).limit('unit', 5, 5000)));
    assert.equal(attempts.filter(Boolean).length,5);
    const sid = randomBytes(32).toString('hex');
    const record = {userId:123, deviceId:'device', expires:Date.now()+30000, idleUntil:Date.now()+10000};
    await first.put(sid, record);
    first.close();
    assert.equal((await second.read(sid, 15000)).deviceId,'device');
    const third = create();
    await third.connect();
    assert.equal((await third.list(123)).length,1);
    const stale = await third.read(sid);
    const fresh = await second.read(sid);
    fresh.setup = { verified:true };
    await second.save(sid,fresh);
    await assert.rejects(third.save(sid,stale), {status:409});
    for (let i=0; i<8; i++) assert.equal(await second.lease(sid,'socket'+i),1);
    assert.equal(await third.lease(sid,'other'),0);
    await second.release(sid,'socket0');
    assert.equal(await third.lease(sid,'other'),1);
    const event = once(events,'closed');
    await third.revoke(123);
    assert.deepEqual(await event,[sid]);
    assert.equal(await second.read(sid),null);
    await assert.rejects(second.save(sid,fresh), {status:409});
    second.close();
    await assert.rejects(second.limit('unit', 5, 1000), {status:503});
});
