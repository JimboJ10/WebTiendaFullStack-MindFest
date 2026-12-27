const test = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {randomBytes} = require('node:crypto');
const express = require('express');
const sandbox = {
    PAYPAL_MODE:'sandbox',PAYPAL_CLIENT_ID:'example',PAYPAL_CLIENT_SECRET:'fixture',
    PAYPAL_MERCHANT_ID:'shop',PAYPAL_WEBHOOK_ID:'WHID'
};
Object.assign(process.env,sandbox,{NODE_ENV:'test',JWT_SECRET:randomBytes(32).toString('hex')});
const pool = require('../db/pool');
const events = require('../services/paypalEvents');
const checkout = require('../services/checkout');
const controller = require('../controllers/checkoutController');
const {setup,validURL} = require('../scripts/paypal-webhook');
const path = '/pagos/paypal/webhook';
const url = 'https://payments.mindfest.com'+path;
const signed = {'Content-Type':'application/json','paypal-auth-algo':'example',
    'paypal-cert-url':'https://api.sandbox.paypal.com/cert','paypal-transmission-id':'tx',
    'paypal-transmission-sig':'signature','paypal-transmission-time':'2026-01-01T00:00:00Z'};

async function listener(t,verification) {
    const app = express();
    app.post(path,events.parse,controller.webhook);
    app.use((err,req,res,next)=>res.sendStatus(err.status || 500));
    const server = app.listen(0,'127.0.0.1');
    await once(server,'listening');
    t.after(()=>{server.close();server.closeAllConnections();});
    const localFetch = global.fetch;
    const calls=[];
    t.mock.method(global,'fetch',async (endpoint,options)=>{
        assert.equal(options.redirect,'error');
        assert.ok(endpoint.startsWith('https://api-m.sandbox.paypal.com/'));
        if (endpoint.endsWith('/token')) return Response.json({access_token:'dummy'});
        assert.ok(endpoint.endsWith('/verify-webhook-signature'));
        calls.push(options.body);
        if (!verification) return new Response(null,{status:503});
        return Response.json({verification_status:verification});
    });
    return {calls,post:(body,headers=signed)=>localFetch('http://127.0.0.1:'+server.address().port+path,
        {method:'POST',headers,body})};
}

const payment = '{ "id":"WH-00001", "event_type":"PAYMENT.CAPTURE.COMPLETED", "resource":{ "value":12.00, "supplementary_data":{"related_ids":{"order_id":"ORDER123"}} } }';
test('El receptor verifica el cuerpo original, confirma sin capturar y responde sin datos privados',async t=>{
    const {calls,post} = await listener(t,'SUCCESS');
    const query = t.mock.method(pool,'query',async sql=>sql.includes('SELECT usuarioid') ?
        {rows:[{usuarioid:31,estado:'reservada'}]} : {rowCount:sql.startsWith('INSERT') ? 1 : 0});
    const confirm = t.mock.method(checkout,'confirm',async ()=>({ventaid:55,usuarioid:31}));
    const response=await post(payment);
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{ok:true});
    assert.ok(calls[0].includes(payment));
    assert.equal(JSON.parse(calls[0]).webhook_id,'WHID');
    assert.equal(JSON.parse(calls[0]).transmission_id,'tx');
    assert.deepEqual(confirm.mock.calls[0].arguments,['ORDER123',31,false]);
    assert.equal(query.mock.calls.length,3);
});

test('Sin firma, firma rechazada o JSON inválido no se consulta la base',async t=>{
    const {post,calls}=await listener(t,'FAILURE');
    const query=t.mock.method(pool,'query',async()=>assert.fail());
    assert.equal((await post(payment,{'Content-Type':'application/json'})).status,400);
    assert.equal((await post('{')).status,400);
    assert.equal((await post(payment)).status,403);
    assert.equal(calls.length,1);
    assert.equal(query.mock.calls.length,0);
});

test('Error temporal de verificación permite el reintento sin consumir el aviso',async t=>{
    const {post}=await listener(t,null);
    const query=t.mock.method(pool,'query',async()=>assert.fail());
    assert.equal((await post(payment)).status,502);
    assert.equal(query.mock.calls.length,0);
});

test('Pagos pendientes y eventos ajenos nunca ejecutan un cobro',async t=>{
    const {post}=await listener(t,'SUCCESS');
    const confirm=t.mock.method(checkout,'confirm',async()=>assert.fail());
    const saved=[];
    t.mock.method(pool,'query',async (sql,params)=>{
        if (sql.startsWith('INSERT')) saved.push(params);
        return {rows:[{estado:'reservada',usuarioid:1}],rowCount:0};
    });
    assert.equal((await post(payment.replace('COMPLETED','PENDING'))).status,200);
    assert.equal((await post(payment.replace('PAYMENT.CAPTURE.COMPLETED','CHECKOUT.ORDER.APPROVED'))).status,200);
    assert.equal(confirm.mock.calls.length,0);
    assert.deepEqual(saved,[['WH-00001','PAYMENT.CAPTURE.PENDING','ORDER123']]);
});

test('Una reversión marca revisión sin modificar el inventario',async t=>{
    const {post}=await listener(t,'SUCCESS');
    const updates=[];
    t.mock.method(pool,'query',async(sql,params)=>{
        if (sql.startsWith('UPDATE')) updates.push([sql,params]);
        return {rows:[{orden:'ORDER123'}],rowCount:0};
    });
    const body=JSON.stringify({id:'WH-2',event_type:'PAYMENT.CAPTURE.REVERSED',resource:{id:'CAPTURE1'}});
    assert.equal((await post(body)).status,200);
    assert.equal(updates.length,1);
    assert.match(updates[0][0],/^UPDATE pago_orden SET revision=true/);
    assert.deepEqual(updates[0][1],[undefined,'CAPTURE1']);
});

test('El registro explícito solo opera en Sandbox y reutiliza la suscripción correcta',async()=>{
    const hooks=[], env={...sandbox,PAYPAL_WEBHOOK_URL:url,PAYPAL_WEBHOOK_ID:''};
    const run = (options,register)=>setup(options,register,async()=> 'token',async(endpoint,opts)=>{
        assert.ok(endpoint.startsWith('https://api-m.sandbox.paypal.com/'));
        if (endpoint.endsWith('-event-types')) return Response.json({event_types:events.types.map(name=>({name}))});
        if (opts.method==='GET') return Response.json({webhooks:hooks});
        hooks.push({...JSON.parse(opts.body),id:'WHID'});
        return Response.json(hooks[0]);
    });
    assert.equal((await run(env,false)).state,'subscription_missing');
    assert.equal(hooks.length,0);
    assert.equal((await run({...env,PAYPAL_MODE:'live'},true)).state,'sandbox_required');
    assert.equal((await run(env,true)).PAYPAL_WEBHOOK_ID,'WHID');
    assert.equal((await run(env,true)).state,'set_webhook_id');
    assert.equal(hooks.length,1);
    assert.equal((await run(sandbox,false)).state,'subscription_ready');
    assert.equal((await run({...env,PAYPAL_WEBHOOK_ID:'other'},true)).state,'subscription_mismatch');
    hooks[0].event_types.pop();
    assert.equal((await run(sandbox,false)).state,'events_missing');
    for(const bad of ['http://localhost'+path,'https://127.0.0.1'+path,url+'?x=1',url+'/',url+':8080'])
        assert.equal(validURL(bad),false);
});
