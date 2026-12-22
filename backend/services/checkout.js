const { randomUUID, createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const pool = require('../db/pool');
const paypal = require('./paypal');
const { fail } = paypal;
const settle = require('./settlement');
const { validarPromocionInternal } = require('../controllers/promocionController');
const shippingOptions = [
    {
        "titulo": "Envío express",
        "tiempo": "1 a 2 semanas",
        "precio": 25
    },
    {
        "titulo": "Envío estandar",
        "tiempo": "2 a 3 semanas",
        "precio": 16
    },
    {
        "titulo": "Envío gratis",
        "tiempo": "1 mes",
        "precio": 0
    }
];
const shippingRates = new Map(shippingOptions.map(item => [item.titulo, item.precio * 100]));

async function transaction(work) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout = '5s'");
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

function cents(price) {
    const value = Number(price);
    const rounded = Math.round(value * 100);
    if (price == null || !Number.isSafeInteger(rounded) || rounded < 0 || Math.abs(rounded-value*100) > 0.00001)
        fail('Importe no válido');
    return rounded;
}

async function quote(db, user, input) {
    const direccionid = Number(input.direccionid);
    const envio_titulo = input.envio_titulo;
    const cupon = input.cupon || '';
    if (!Number.isSafeInteger(direccionid) || !shippingRates.has(envio_titulo) ||
        typeof cupon !== 'string' || cupon.length > 255) fail('Revisa la dirección, el envío y el cupón',400);
    const { rows: [address] } = await db.query(`SELECT * FROM direccion WHERE usuarioid=$1
        AND direccionid=$2 FOR SHARE`, [user,direccionid]);
    if (!address) fail('Dirección no disponible',403);
    const addressHash = createHash('sha256').update(JSON.stringify(address)).digest('hex');
    const { rows: items } = await db.query(`SELECT c.carritoid,c.productoid,c.cantidad,p.precio,p.stock
        FROM carrito c JOIN producto p USING(productoid) WHERE c.usuarioid=$1
        ORDER BY c.productoid FOR UPDATE OF p,c`, [user]);
    if (!items.length) fail('El carrito está vacío');
    const lines = items.map(({ carritoid,productoid,cantidad,precio,stock }) => {
        if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > stock) fail('Stock insuficiente');
        return { carritoid, productoid, cantidad, amount: cents(precio) * cantidad };
    });
    const subtotal = lines.reduce((sum,line) => sum + line.amount,0);
    let discount = 0, freeShipping = 0, promo = null;
    if (cupon) {
        await db.query('SELECT promocionid FROM promocion WHERE codigo=$1 FOR UPDATE',[cupon]);
        const valid = await validarPromocionInternal(cupon, items, user, db);
        if (!valid.valida) fail(valid.error);
        const p = valid.promocion;
        promo = p.promocionid;
        const { rows: [held] } = await db.query(
            'SELECT count(DISTINCT orden)::int AS n FROM reserva_producto WHERE promocionid=$1',[promo]);
        if (p.limite_usos && Number(p.usos_actuales) + held.n >= p.limite_usos) fail('Cupón agotado');
        discount = cents(valid.descuento_calculado);
        if (p.tipo_descuento === 'envio_gratis') freeShipping = shippingRates.get(envio_titulo);
    }
    const shipping = shippingRates.get(envio_titulo) - freeShipping;
    const total = subtotal - discount + shipping;
    if (!Number.isSafeInteger(subtotal) || discount > subtotal || total < 1 || total > 99999999999)
        fail('Importe de compra no válido');
    const { rows: [fee] } = await db.query("SELECT valor FROM configuracion_sistema WHERE clave='comision_paypal'");
    const estimatedFee = Math.round(total * Number(fee?.valor ?? 3.5) / 100);
    if (!(estimatedFee >= 0 && estimatedFee <= total)) fail('Revisa la configuración de comisión');
    return { direccionid,addressHash,envio_titulo,cupon,promo,lines,subtotal,discount,freeShipping,shipping,total,estimatedFee };
}

async function create(user, input) {
    const q = await transaction(async db => {
        if ((await db.query("SELECT 1 FROM pago_orden WHERE usuarioid=$1 AND estado='reservada'",[user])).rowCount)
            fail('Ya existe un pago pendiente. Comprueba su estado antes de continuar.');
        return quote(db, user, input);
    });
    if (input.total_esperado !== q.total) fail('El total ha cambiado. Actualiza el carrito antes de pagar.');
    const ref = randomUUID();
    const id = await paypal.create(ref,q.total);
    await pool.query(`INSERT INTO pago_orden(orden,usuarioid,referencia,cotizacion)
        VALUES ($1,$2,$3,$4)`,[id,user,ref,q]);
    return { id, total: q.total };
}

async function load(db, id, user, lock = false) {
    if (typeof id !== 'string' || !/^[A-Z0-9]{5,64}$/.test(id)) fail('Orden inválida',400);
    const { rows: [row] } = await db.query(`SELECT *, creado < now()-interval '15 minutes' AS vencida
        FROM pago_orden WHERE orden=$1 AND usuarioid=$2` + (lock ? ' FOR UPDATE' : ''),[id,user]);
    if (!row) fail('Orden no disponible',404);
    if (row.estado === 'rechazada') fail('Pago rechazado');
    return row;
}

async function reserve(id,user) {
    return transaction(async db => {
        await db.query('SELECT pg_advisory_xact_lock(789,$1)',[user]);
        const row = await load(db,id,user,true);
        if (row.estado !== 'creada') return row;
        if (row.vencida) fail('La orden ha caducado. Actualiza el carrito.');
        if ((await db.query("SELECT 1 FROM pago_orden WHERE usuarioid=$1 AND estado='reservada'",[user])).rowCount)
            fail('Ya existe un pago pendiente');
        const q = await quote(db,user,row.cotizacion);
        if (!isDeepStrictEqual(row.cotizacion,q)) fail('La compra ha cambiado. Vuelve a revisar el carrito.');
        await db.query("SELECT set_config('mindfest.operacion',$1,true)",['Reserva '+id]);
        for (const line of q.lines) {
            const result = await db.query(`UPDATE producto SET stock=stock-$2
                WHERE productoid=$1 AND stock >= $2`,[line.productoid,line.cantidad]);
            if (!result.rowCount) fail('Stock insuficiente');
            await db.query(`INSERT INTO reserva_producto(orden,productoid,cantidad,direccionid,promocionid)
                VALUES ($1,$2,$3,$4,$5)`,[id,line.productoid,line.cantidad,q.direccionid,q.promo]);
        }
        await db.query("UPDATE pago_orden SET estado='reservada' WHERE orden=$1",[id]);
        return { ...row, estado:'reservada' };
    });
}

const receipt = row => ({ ventaid:row.ventaid, usuarioid:row.usuarioid, total_pagar:row.cotizacion.total / 100, nueva:false });

// La reserva persiste si falla la red. No liberar inventario ni repetir un cobro incierto.
async function confirm(id, user, allowCapture = true) {
    let row = await load(pool,id,user);
    if (row.estado === 'pagada') return receipt(row);
    let payment = paypal.verifyOrder(await paypal.get(id),row);
    if (payment?.denied && row.estado === 'creada') fail('Orden anulada');
    if (!payment && allowCapture) {
        row = await reserve(id,user);
        if (row.estado === 'pagada') return receipt(row);
        if (row.vencida) fail('Orden pendiente de conciliación');
        try {
            await paypal.capture(id,row.referencia);
        } catch {
            // La respuesta puede haberse perdido después de realizar el cobro.
        }
        payment = paypal.verifyOrder(await paypal.get(id),row);
    }
    if (!payment) fail('No se ha confirmado el pago. Revisa el estado de la compra.');
    return transaction(async db => {
        const latest = await load(db,id,user,true);
        if (latest.estado === 'pagada') return receipt(latest);
        if (latest.estado !== 'reservada') fail('Pago sin reserva. Requiere revisión.');
        if (!payment.denied) return settle(db,latest,payment);
        await db.query("SELECT set_config('mindfest.operacion',$1,true)",['Liberación '+id]);
        await db.query(`UPDATE producto p SET stock=stock+r.cantidad FROM reserva_producto r
            WHERE p.productoid=r.productoid AND r.orden=$1`,[id]);
        await db.query('DELETE FROM reserva_producto WHERE orden=$1',[id]);
        await db.query("UPDATE pago_orden SET estado='rechazada' WHERE orden=$1",[id]);
        return { denied:true };
    });
}

module.exports = { create, confirm, quote, transaction, shippingOptions };
