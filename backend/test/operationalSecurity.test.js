const test = require('node:test');
const assert = require('node:assert/strict');
const { createWithRetry } = require('../scripts/backup');
const { sendAlert, checkMail } = require('../services/alertMail');
const { monitor } = require('../services/securityMonitor');

test('Una espera de PostgreSQL termina en una sola copia correcta', async () => {
    const waits = [], events = [];
    let calls = 0;
    const result = await createWithRetry(async () => {
        if (++calls < 3) throw Object.assign(Error(), {program:'pg_dump'});
        return 'ok';
    }, ms => waits.push(ms), event => events.push(event));
    assert.equal(result,'ok');
    assert.deepEqual(waits,[60000,60000]);
    assert.deepEqual(events,['backup_retry','backup_retry']);
});

test('Se limita la espera a tres reintentos y no se repiten fallos de disco', async () => {
    for (const [error, expected] of [[{program:'pg_dump'},4],[{code:'ENOSPC'},1]]) {
        let calls = 0;
        await assert.rejects(createWithRetry(async () => {
            calls++;
            throw Object.assign(Error(),error);
        }, () => {}, () => {}),error);
        assert.equal(calls,expected);
    }
});

const env = {EMAIL_USER:'api@example.org',EMAIL_PASS:'private',SECURITY_ALERT_EMAIL:'ops@example.org'};
test('El remitente verificado puede ser distinto del usuario SMTP', async () => {
    const custom = {...env, SMTP_HOST:'smtp.example.org', EMAIL_USER:'login', EMAIL_FROM:'shop@example.org'};
    let sent;
    await sendAlert({event:'backup_failed'},custom,options => ({
        async sendMail(message) { sent = {options,message}; }
    }));
    assert.equal(sent.options.host,custom.SMTP_HOST);
    assert.equal(sent.options.auth.user,custom.EMAIL_USER);
    assert.equal(sent.message.from.address,custom.EMAIL_FROM);
});

test('Verificar SMTP no envía mensajes y los errores no revelan datos privados', async () => {
    const calls = [];
    const transport = options => ({verify:async () => calls.push(options)});
    assert.equal((await checkMail(env,false,transport)).event,'alert_config_ok');
    assert.equal((await checkMail({...env,SMTP_PORT:'465'},true,transport)).event,'alert_smtp_ok');
    assert.equal(calls.length,1);
    assert.equal(calls[0].secure,true);
    const failed = await checkMail(env,true,() => ({verify(){throw Error(env.EMAIL_PASS);}}));
    assert.deepEqual(failed,{event:'alert_smtp_failed'});
    const result = await checkMail({...env,SECURITY_ALERT_EMAIL:'a@b,c@d',SMTP_PORT:'0'},true,transport);
    assert.deepEqual(result.invalid.sort(),['SECURITY_ALERT_EMAIL','SMTP_PORT']);
    assert.equal(calls.length,1);
});

test('Alerta única por fallo de registro y minuto, con TLS y sin recursión', async () => {
    const entries = [], messages = [];
    const report = monitor(entry => entries.push(entry.event), item => sendAlert(item,env,options => ({
        async sendMail(message) {
            messages.push({message,options});
            throw Error('private');
        }
    })), () => 0);
    report('security_log_write_failed');
    report('security_log_write_failed');
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(entries,['security_log_write_failed','alert_delivery_failed']);
    assert.equal(messages.length,1);
    assert.equal(messages[0].options.requireTLS,true);
    assert.equal(messages[0].options.port,587);
    assert.equal(messages[0].message.to.address,env.SECURITY_ALERT_EMAIL);
    assert.ok(!messages[0].message.text.includes(env.EMAIL_PASS));
});
