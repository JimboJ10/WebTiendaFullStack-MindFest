const test = require('node:test');
const assert = require('node:assert/strict');
const {monitor,startupFailure} = require('../services/securityMonitor');
const health = require('../services/serviceHealth');
const {securityEmail} = require('../services/securityEmail');

test('El cierre por fallo de arranque espera al registro y al correo', async () => {
    const results = [];
    const record = monitor(async item => {
        await new Promise(resolve => setImmediate(resolve));
        results.push(item.event);
    }, async () => { results.push('smtp'); });
    await startupFailure(record);
    assert.deepEqual(results.sort(),['smtp','startup_failed']);
});

test('El cierre tiene límite aunque no responda el transporte', async t => {
    const entries = [];
    t.mock.method(console,'error',line => entries.push(JSON.parse(line).event));
    await startupFailure(() => new Promise(()=>{}),5);
    assert.deepEqual(entries,['startup_alert_timeout']);
});

test('Solo se indica recuperación tras un fallo del mismo servicio', () => {
    for (const [failure,recovery] of [['redis_unavailable','redis_recovered'],['postgres_disconnected','postgres_recovered']]) {
        const events = [];
        const state = health(event => events.push(event),failure,recovery);
        state.ready();
        state.failed();
        state.failed();
        state.ready();
        state.ready();
        assert.deepEqual(events,[failure,failure,recovery]);
        assert.match(securityEmail({event:recovery}).subject,/Informativa/);
    }
});

test('Se conserva la alerta local y se limita por tipo de correo durante 15 minutos', async () => {
    const sent = [], entries = [];
    let now = 0;
    const record = monitor(data => entries.push(data), data => sent.push(data.event), () => now,900000);
    await record('redis_unavailable');
    now = 60000;
    await record('redis_unavailable');
    await record('redis_recovered');
    now = 900000;
    await record('redis_unavailable');
    assert.deepEqual(sent,['redis_unavailable','redis_recovered','redis_unavailable']);
    assert.equal(entries.length,4);
    assert.equal(entries[1].mailSuppressed,true);
    assert.equal(entries[1].alert,true);
});

test('Un fallo de SMTP permite reintentar en la siguiente ventana sin filtrar la excepción', async () => {
    let now = 0, attempts = 0;
    const entries = [];
    const record = monitor(entry => entries.push(entry), () => {
        if (++attempts === 1) throw Error('privado');
    }, () => now,900000);
    await record('denied');
    now += 60000;
    await record('denied');
    assert.equal(attempts,2);
    assert.equal(entries[1].sourceEvent,'denied');
    assert.ok(!JSON.stringify(entries).includes('privado'));
});
