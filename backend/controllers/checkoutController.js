const pool = require('../db/pool');
const paypal = require('../services/paypal');
const checkout = require('../services/checkout');
const { limit } = require('../middlewares/session');

function endpoint(action) {
    return async (req,res,next) => {
        try {
            const result = await action(req);
            if (result?.denied) return res.status(409).json({ error:'Pago rechazado' });
            if (result?.ventaid) res.locals.auditResource = result.ventaid;
            if (result?.estado) req.app.get('io')?.to('admin-room').emit('venta-actualizada',
                { ventaid:req.params.ventaid, estado:result.estado });
            if (result?.nueva) {
                const io = req.app.get('io');
                io?.to('cart:' + result.usuarioid).emit('new-carrito');
                io?.to('admin-room').emit('nueva-venta', { ...result, fecha:new Date(), estado:'Procesando' });
            }
            res.json(result || { ok:true });
        } catch (err) {
            if (err instanceof paypal.CheckoutError) return res.status(err.status).json({ error:err.message });
            next(err);
        }
    };
}

const configuration = endpoint(async req => {
    const { rows: [pending] } = await pool.query(
        "SELECT orden FROM pago_orden WHERE usuarioid=$1 AND estado='reservada'",[req.user.id]);
    const envios = checkout.shippingOptions;
    try { return { envios, clientId:paypal.config().id, pending:pending?.orden }; }
    catch { return { envios, clientId:null }; }
});
const create = endpoint(async req => {
    if (!await limit('checkout:' + req.user.id, 12, 60000)) paypal.fail('Espera antes de volver a pagar',429);
    return checkout.create(req.user.id, req.body);
});
const confirm = endpoint(async req => {
    if (!await limit('confirm:' + req.user.id, 20, 60000)) paypal.fail('Espera antes de volver a comprobar',429);
    return checkout.confirm(req.body.orderID, req.user.id);
});

const webhook = endpoint(async req => {
    const event = req.body;
    if (typeof event?.id !== 'string' || typeof event.event_type !== 'string') paypal.fail('Aviso incompleto',400);
    await paypal.verifyWebhook(req);
    const order = event.resource?.supplementary_data?.related_ids?.order_id;
    if ((await pool.query('SELECT 1 FROM pago_aviso WHERE evento=$1',[event.id])).rowCount) return;
    let result;
    if (order && ['PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.DENIED','PAYMENT.CAPTURE.DECLINED'].includes(event.event_type)) {
        const { rows: [row] } = await pool.query('SELECT usuarioid,estado FROM pago_orden WHERE orden=$1',[order]);
        if (row && row.estado !== 'rechazada') {
            result = await checkout.confirm(order,row.usuarioid,false);
            if (result.denied) result = null;
        }
    }
    if (['PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'].includes(event.event_type)) {
        const capture = event.resource?.supplementary_data?.related_ids?.capture_id || event.resource?.id;
        await pool.query('UPDATE pago_orden SET revision=true WHERE orden=$1 OR captura=$2',[order,capture]);
    }
    await pool.query('INSERT INTO pago_aviso(evento,tipo,orden) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [event.id,event.event_type,order]);
    return result;
});

const transitions = {
    Procesando:['Confirmado','Enviado','Entregado','Cancelado'],
    Confirmado:['Enviado','Entregado','Cancelado'],
    Enviado:['Entregado'],
    Entregado:[], Cancelado:[]
};

const updateStatus = endpoint(req => checkout.transaction(async db => {
    const id = req.params.ventaid;
    const { estadoid, nota_estado } = req.body;
    await db.query('SELECT ventaid FROM venta WHERE ventaid=$1 FOR UPDATE',[id]);
    const { rows: [status] } = await db.query(`SELECT a.nombre AS anterior, b.nombre AS siguiente
        FROM venta v JOIN estado_venta a ON a.estadoid=v.estadoid JOIN estado_venta b ON b.estadoid=$2
        WHERE v.ventaid=$1`,[id,estadoid]);
    if (!status) paypal.fail('Venta o estado inexistente',404);
    if (status.anterior === status.siguiente) return { message:'Sin cambios', stock_restaurado:false };
    if (!transitions[status.anterior]?.includes(status.siguiente)) paypal.fail('Cambio de estado no permitido');
    await db.query('UPDATE venta SET estadoid=$1,nota_estado=$2 WHERE ventaid=$3',[estadoid,nota_estado,id]);
    const cancelled = status.siguiente === 'Cancelado';
    if (cancelled) {
        await db.query("SELECT set_config('mindfest.operacion',$1,true)",['Cancelación '+id]);
        const { rows } = await db.query(`SELECT productoid,sum(cantidad)::int AS cantidad FROM detalleventa
            WHERE ventaid=$1 GROUP BY productoid ORDER BY productoid`,[id]);
        for (const line of rows) {
            await db.query(`UPDATE producto SET stock=stock+$1,nventas=GREATEST(nventas-1,0)
                WHERE productoid=$2`,[line.cantidad,line.productoid]);
        }
        // Cancelar la preparación no demuestra que la pasarela haya devuelto el dinero.
        await db.query('UPDATE pago_orden SET revision=true WHERE ventaid=$1',[id]);
    }
    return { message:'Estado actualizado correctamente', stock_restaurado:cancelled, estado:status.siguiente };
}));

module.exports = { configuration, create, confirm, webhook, updateStatus };
