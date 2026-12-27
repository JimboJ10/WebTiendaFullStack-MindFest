const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const paypal = require('../services/paypal');

process.env.NODE_ENV = 'test';
process.env.PAYPAL_MODE = 'sandbox';
process.env.PAYPAL_CLIENT_ID = 'fixture';
process.env.PAYPAL_CLIENT_SECRET = 'fixture';
process.env.PAYPAL_WEBHOOK_ID = 'fixture';
process.env.PAYPAL_MERCHANT_ID = 'shop';

function paid(row, status='COMPLETED') {
    const amount = { currency_code:'USD', value:(row.cotizacion.total/100).toFixed(2) };
    return { id:row.orden, intent:'CAPTURE', status,
        purchase_units:[{ custom_id:row.referencia, payee:{merchant_id:'shop'},amount,
            payments:{ captures:status==='APPROVED' ? [] : [{ id:'PAY'+row.orden, status,amount, final_capture:true,
                seller_receivable_breakdown:{paypal_fee:{currency_code:'USD',value:'1.26'}} }] } }] };
}
test('La API bloquea pagos sin secreto y no habilita cobros reales en pruebas', t => {
    const secret=process.env.PAYPAL_CLIENT_SECRET;
    try {
        delete process.env.PAYPAL_CLIENT_SECRET;
        assert.throws(paypal.config, paypal.CheckoutError);
        process.env.PAYPAL_CLIENT_SECRET=secret;
        process.env.PAYPAL_MODE='live';
        assert.throws(paypal.config, paypal.CheckoutError);
    } finally {
        process.env.PAYPAL_CLIENT_SECRET=secret;
        process.env.PAYPAL_MODE='sandbox';
    }
});

test('PayPal valida orden, comercio, moneda, total, referencia y captura final', () => {
    const row = { orden:'ORDEN', referencia:'ref', cotizacion:{ total:3200 } };
    assert.deepEqual(paypal.verifyOrder(paid(row),row),{id:'PAYORDEN',fee:126});
    assert.equal(paypal.verifyOrder(paid(row,'APPROVED'),row),null);
    for (const change of [
        o => o.id='otra', o => o.purchase_units[0].payee.merchant_id='otro',
        o => o.purchase_units[0].amount.value='10.00', o => o.purchase_units[0].amount.currency_code='EUR',
        o => o.purchase_units[0].custom_id='otro', o => o.purchase_units[0].payments.captures[0].status='PENDING',
        o => o.purchase_units[0].payments.captures[0].final_capture=false
    ]) {
        const order = paid(row);
        change(order);
        assert.throws(() => paypal.verifyOrder(order,row),paypal.CheckoutError);
    }
});

test('El webhook exige firma válida y los reintentos de PayPal conservan la clave de captura',async t => {
    const calls = [];
    t.mock.method(global,'fetch', async (url,opts) => {
        calls.push({url,opts});
        assert.ok(url.startsWith('https://api-m.sandbox.paypal.com/'));
        return Response.json(url.endsWith('token') ? {access_token:'dummy'} : {verification_status:'FAILURE'});
    });
    await assert.rejects(paypal.verifyWebhook({ get:()=>null }), /firma/);
    await assert.rejects(paypal.verifyWebhook({ get:()=>'dummy',body:{} }), /Firma/);
    await paypal.capture('ORDEN','ref');
    await paypal.capture('ORDEN','ref');
    assert.deepEqual(calls.filter(c=>c.url.endsWith('/capture')).map(c=>c.opts.headers['PayPal-Request-Id']),['C-ref','C-ref']);
});

// Solo sobre una restauración local desechable. No hay conexión con PayPal ni envío de correos.
test('PostgreSQL: cobro, concurrencia, conciliación, contabilidad y cancelación', {
    skip: !process.env.QA_CHECKOUT_DB, timeout: 30000
}, async t => {
    assert.match(process.env.QA_CHECKOUT_DB,/^qa789_\d{8}_\d{6}$/);
    process.env.DB_DATABASE=process.env.QA_CHECKOUT_DB;
    const pool = require('../db/pool');
    t.after(()=>pool.end());
    assert.equal(pool.options.host,'127.0.0.1');
    assert.equal(String(pool.options.port),process.env.QA_CHECKOUT_DB==='qa789_20000101_000000' ? '55433' : '55432');
    const run = async (sql,...args) => (await pool.query(sql,args)).rows;
    assert.equal((await run('SELECT current_database() AS db'))[0].db,process.env.QA_CHECKOUT_DB);
    const checkout = require('../services/checkout');
    const controller = require('../controllers/checkoutController');
    const tag = randomUUID().slice(0,8);
    const one = async (sql,...args)=>(await run(sql,...args))[0];
    const { productoid:p } = await one("INSERT INTO producto(titulo,stock,precio,nventas) VALUES ($1,1,20,0) RETURNING productoid",'QA'+tag);
    const code='TEST'+tag;
    await run("INSERT INTO promocion(codigo,nombre,tipo_descuento,valor_descuento,fecha_inicio,fecha_fin,activo,usos_actuales,limite_usos) VALUES ($1,$1,'porcentaje',10,now()-interval '1 day',now()+interval '1 day',true,0,1)",code);
    const buyer = async n => {
        const {usuarioid:user} = await one('INSERT INTO usuario(email) VALUES ($1) RETURNING usuarioid',tag+n+'@example.test');
        const {direccionid} = await one('INSERT INTO direccion(usuarioid) VALUES ($1) RETURNING direccionid',user);
        await run('INSERT INTO carrito(usuarioid,productoid,cantidad,precio) VALUES ($1,$2,1,1)',user,p);
        return { user,input:{ direccionid, envio_titulo:'Envío estandar', cupon:code, total_esperado:3400 } };
    };
    const a=await buyer(1), b=await buyer(2);
    const orders = new Map();
    let deny=false, captures=0, pending=false;
    t.mock.method(paypal,'create',async (ref,total)=>{
        const id=randomUUID().replaceAll('-','').slice(0,17).toUpperCase();
        orders.set(id,paid({orden:id,referencia:ref,cotizacion:{total}},'APPROVED'));
        return id;
    });
    t.mock.method(paypal,'get',async id=>orders.get(id));
    t.mock.method(paypal,'capture',async (id,ref)=>{
        captures++;
        if (pending) throw Error('Respuesta pendiente');
        orders.set(id,paid({orden:id,referencia:ref,cotizacion:{total:3400}},deny?'DECLINED':'COMPLETED'));
        throw Error('Respuesta perdida tras procesar el pago');
    });
    const stock=async ()=>(await one('SELECT stock FROM producto WHERE productoid=$1',p)).stock;
    await assert.rejects(checkout.create(a.user,{...a.input,total_esperado:100}),/total/);
    await assert.rejects(checkout.create(a.user,b.input),/Dirección/);
    const x=await checkout.create(a.user,a.input), y=await checkout.create(b.user,b.input);
    await assert.rejects(checkout.confirm(x.id,b.user),/disponible/);
    await run('UPDATE producto SET precio=22 WHERE productoid=$1',p);
    await assert.rejects(checkout.confirm(x.id,a.user),/cambiado/);
    await run('UPDATE producto SET precio=20 WHERE productoid=$1',p);
    assert.equal(captures,0);
    deny=true;
    assert.equal((await checkout.confirm(x.id,a.user)).denied,true);
    assert.equal(await stock(),1);
    deny=false;
    const z=await checkout.create(a.user,a.input);
    pending=true;
    const race=await Promise.allSettled([checkout.confirm(z.id,a.user),checkout.confirm(y.id,b.user)]);
    assert.equal(race.filter(r=>r.status==='fulfilled').length,0);
    assert.equal(captures,2);
    assert.equal(await stock(),0);
    const held=await one("SELECT * FROM pago_orden WHERE estado='reservada' AND orden IN ($1,$2)",z.id,y.id);
    const {orden:id,usuarioid:user}=held;
    orders.set(id,paid(held));
    // Inyectar un fallo de contabilidad tras insertar los detalles de la venta.
    const settle=require('../services/settlement');
    await assert.rejects(checkout.transaction(async db => {
        const rejectLedger = { query(sql,args) {
            if (sql.includes('INSERT INTO asiento_contable')) throw Error('Asiento no disponible');
            return db.query(sql,args);
        }};
        return settle(rejectLedger,held,{id:'PAY'+id,fee:126});
    }),/Asiento no disponible/);
    assert.equal((await run('SELECT 1 FROM venta WHERE transaccion=$1','PAY'+id)).length,0);
    assert.equal((await run('SELECT 1 FROM flujo_caja WHERE referencia_documento=$1','PAY'+id)).length,0);
    assert.equal((await run('SELECT 1 FROM reserva_producto WHERE orden=$1',id)).length,1);

    // Conciliar el mismo pago desde el webhook y la pantalla de aprobación.
    t.mock.method(paypal,'verifyWebhook',async ()=>{});
    const event={id:'EVENT'+id,event_type:'PAYMENT.CAPTURE.COMPLETED',
        resource:{supplementary_data:{related_ids:{order_id:id}}}};
    const notify=()=>new Promise((resolve,reject)=>controller.webhook({
        body:event,app:{get:()=>null}
    },{locals:{},json:resolve,status:()=>({json:reject})},reject));
    const results=await Promise.all([notify(),checkout.confirm(id,user),notify()]);
    await notify();
    assert.equal((await run('SELECT 1 FROM pago_aviso WHERE evento=$1',event.id)).length,1);
    assert.deepEqual(results[0],{ok:true});
    assert.deepEqual(results[2],{ok:true});
    assert.equal((await run('SELECT 1 FROM venta WHERE transaccion=$1','PAY'+id)).length,1);
    assert.equal(captures,2);
    const sale=await one('SELECT * FROM venta WHERE ventaid=$1',results[1].ventaid);
    event.id='REFUND'+id;
    event.event_type='PAYMENT.CAPTURE.REFUNDED';
    event.resource={id:'REF'+id,links:[{rel:'up',href:'https://api.sandbox.paypal.com/v2/payments/captures/PAY'+id}]};
    await notify();
    await notify();
    assert.equal((await one('SELECT revision FROM pago_orden WHERE orden=$1',id)).revision,true);
    assert.equal((await one('SELECT orden FROM pago_aviso WHERE evento=$1',event.id)).orden,id);
    assert.equal(await stock(),0);
    assert.equal(Number(sale.subtotal),34);
    assert.equal(Number(sale.descuento_total),2);
    assert.equal(Number(sale.comision_pasarela),1.26);
    const balance=await one('SELECT SUM(debe) AS d,SUM(haber) AS h FROM detalle_asiento d JOIN asiento_contable a USING(asientoid) WHERE a.referencia_documento=$1',sale.transaccion);
    assert.equal(Number(balance.d),34);
    assert.equal(Number(balance.h),34);
    const cash=await one("SELECT sum(CASE WHEN tipo='Ingreso' THEN monto ELSE -monto END) AS neto FROM flujo_caja WHERE referencia_documento=$1",sale.transaccion);
    assert.equal(Number(cash.neto),32.74);
    assert.equal((await one('SELECT usos_actuales FROM promocion WHERE codigo=$1',code)).usos_actuales,1);
    const report = await new Promise((resolve,reject) =>
        require('../controllers/reportesController').reporteVentasPeriodo({query:{}},{
            status:code=>({json:code===200 ? resolve : reject})
        }));
    const expected=await one('SELECT sum(subtotal) AS total,count(*) AS n FROM venta');
    assert.equal(Number(report.resumen.total_facturado),Number(expected.total));
    assert.equal(Number(report.resumen.total_ventas),Number(expected.n));
    assert.equal(Number(report.ventas.find(v=>v.ventaid===sale.ventaid).total),34);
    const cancel=()=>new Promise((resolve,reject)=>controller.updateStatus({
        params:{ventaid:sale.ventaid},body:{estadoid:5},app:{get:()=>null}
    },{locals:{},json:resolve,status:()=>({json:reject})},reject));
    const cancelled=await Promise.all([cancel(),cancel()]);
    assert.equal(cancelled.filter(r=>r.stock_restaurado).length,1);
    assert.equal(await stock(),1);
    assert.equal((await run('SELECT 1 FROM reserva_producto WHERE productoid=$1',p)).length,0);
    assert.equal((await one("SELECT has_table_privilege('movimiento_stock','UPDATE,DELETE') AS modificar")).modificar,false);
});
