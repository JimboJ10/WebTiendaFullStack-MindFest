const express = require('express');
const paypal = require('./paypal');
const monitor = require('./securityMonitor');
const parse = express.json({
    limit:'100kb',
    verify(req,res,body,encoding) {
        if (encoding !== 'utf-8') throw Error('Se requiere UTF-8');
        req.paypalBody = body.toString('utf8');
    }
});
const types = ['COMPLETED','DECLINED','DENIED','PENDING','REFUNDED','REVERSED'].map(t=>'PAYMENT.CAPTURE.'+t);
const identifier = id => typeof id === 'string' && /^[A-Z0-9]{5,64}$/.test(id);

// PayPal puede indicar la captura de un reembolso mediante el enlace superior.
// Solo se extrae el identificador, nunca se visita la URL recibida.
function parent(resource,kind) {
    if (!Array.isArray(resource.links)) return;
    const prefix = kind==='capture' ? '/v2/payments/captures/' : '/v2/checkout/orders/';
    for (const link of resource.links) {
        if (link?.rel!=='up' || typeof link.href!=='string' || !URL.canParse(link.href)) continue;
        const url = new URL(link.href);
        if (url.protocol!=='https:' || !/^api(-m)?(\.sandbox)?\.paypal\.com$/.test(url.hostname)) continue;
        const id = url.pathname.slice(prefix.length);
        if (url.pathname.startsWith(prefix) && identifier(id)) return id;
    }
}

async function handle(req,pool,checkout) {
    const event = req.body;
    if (typeof event?.id!=='string' || !/^[A-Za-z0-9_-]{1,100}$/.test(event.id) ||
        typeof event.event_type!=='string' || !event.event_type || event.event_type.length>100)
        paypal.fail('Aviso incompleto',400);
    try { await paypal.verifyWebhook(req); }
    catch (error) {
        if ([400,403].includes(error.status)) monitor.report('paypal_signature_rejected',5);
        else monitor.report('paypal_verification_failed');
        throw error;
    }
    const type = event.event_type;
    if (!types.includes(type)) return;
    const resource = event.resource;
    if (!resource || typeof resource!=='object' || Array.isArray(resource)) paypal.fail('Aviso incompleto',400);
    if ((await pool.query('SELECT 1 FROM pago_aviso WHERE evento=$1',[event.id])).rowCount) return;
    const ids = resource.supplementary_data?.related_ids || {};
    let order = ids.order_id ?? parent(resource,'order');
    if (order!==undefined && !identifier(order)) paypal.fail('Orden inválida',400);
    let result, review = false;
    if (type.endsWith('.REFUNDED') || type.endsWith('.REVERSED')) {
        const capture = ids.capture_id ?? parent(resource,'capture') ?? (type.endsWith('.REVERSED') ? resource.id : undefined);
        if (capture!==undefined && !identifier(capture)) paypal.fail('Captura inválida',400);
        const {rows} = await pool.query(
            `UPDATE pago_orden SET revision=true
             WHERE (orden=$1 AND ($2::text IS NULL OR captura IS NULL OR captura=$2))
                OR ($1::text IS NULL AND captura=$2) RETURNING orden`,[order,capture]);
        order = rows[0]?.orden ?? order;
        review = true;
    } else if (order) {
        const {rows:[row]} = await pool.query('SELECT usuarioid,estado FROM pago_orden WHERE orden=$1',[order]);
        if (!row) review = true;
        else if (row.estado!=='rechazada' && !type.endsWith('.PENDING')) {
            // Consultar el estado real de la orden. Un aviso nunca inicia otra captura.
            result = await checkout.confirm(order,row.usuarioid,false);
            if (result.denied) result = null;
        }
    } else review = true;
    const saved = await pool.query('INSERT INTO pago_aviso(evento,tipo,orden) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [event.id,type,order]);
    if (saved.rowCount) {
        if (review) monitor.report('paypal_review');
        else monitor.info('paypal_notice');
    }
    return result;
}
module.exports = {parse,types,handle};
