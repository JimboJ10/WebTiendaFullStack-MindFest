const test = require('node:test');
const assert = require('node:assert/strict');
const {securityEmail} = require('../services/securityEmail');
const nodemailer = require('nodemailer');

test('Alerta en español con logo integrado, fecha, gravedad y alternativa de texto', async () => {
    const message = securityEmail({event:'redis_unavailable',time:'2026-12-27T12:45:18Z',count:3, secret:'privado'});
    for (const body of [message.html, message.text]) {
        assert.match(body,/Redis no respondió/);
        assert.match(body,/Gravedad: Alta/);
        assert.match(body,/diciembre de 2026/);
        assert.match(body,/GMT/);
        assert.match(body,/redis_ready/);
        assert.match(body,/minuto: 3/);
        assert.doesNotMatch(body,/privado|PRUEBA/);
    }
    assert.ok(message.html.includes('cid:' + message.attachments[0].cid));
    const result = await nodemailer.createTransport({streamTransport:true,buffer:true}).sendMail(message);
    const mime = result.message.toString();
    for (const type of ['text/plain','text/html','image/png','multipart/related','Content-ID: <logo@mindfest.local>']) {
        assert.ok(mime.includes(type),type);
    }
});

test('Avisos de cuenta escapan el contenido y omiten información interna', () => {
    const msg = securityEmail({event:'Se cambió tu contraseña <b>texto</b>',requestId:'a'.repeat(36)}, {account:true});
    assert.match(msg.html,/&lt;b&gt;/);
    assert.doesNotMatch(msg.html,/<b>|Referencia|a{36}/);
    assert.match(msg.text,/cierra las demás sesiones/);
});

test('Los códigos desconocidos no se reflejan y la simulación está identificada', () => {
    const msg = securityEmail({event:'secret\r\nBcc: x', requestId:'secret'}, {sample:true});
    for (const body of [msg.subject,msg.html,msg.text]) {
        assert.match(body,/PRUEBA/);
        assert.doesNotMatch(body,/secret/);
    }
    assert.match(securityEmail({event:'login_failed'}).subject,/Media/);
    assert.match(securityEmail({event:'backup_failed'}).text,/PostgreSQL/);
});
