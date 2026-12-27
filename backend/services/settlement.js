// Todos los importes internos son centavos. La transacción pertenece al servicio de compra.
const dollars = cents => (cents / 100).toFixed(2);

async function accounting(db, sale, user, q, capture, fee) {
    const netProducts = q.subtotal - q.discount;
    const ref = sale.nventa;
    const { rows: [entry] } = await db.query(`
        INSERT INTO asiento_contable(numero_asiento,fecha_asiento,descripcion,tipo_asiento,
            referencia_documento,tipo_documento,total_debe,total_haber,estado)
        VALUES ($1,current_date,$2,'Automatico',$3,'Venta',$4,$4,'Aprobado') RETURNING asientoid`,
        ['AS-VENTA-' + ref, 'Venta ' + ref, capture, dollars(q.total)]);
    for (const [code, label, debit, credit] of [
        ['1102','Ingreso neto', q.total - fee, 0],
        ['5105','Comisiones PayPal', fee, 0],
        ['4101','Ventas', 0, netProducts],
        ['4103','Ingresos por Envío', 0, q.shipping]
    ]) {
        if (!debit && !credit) continue;
        const detail = await db.query(`INSERT INTO detalle_asiento
            (asientoid,cuentaid,debe,haber,descripcion,referencia)
            SELECT $1,cuentaid,$2,$3,$4,$5 FROM plan_cuentas WHERE codigo=$6`,
            [entry.asientoid, dollars(debit), dollars(credit), label + ' ' + ref, capture, code]);
        if (detail.rowCount !== 1) throw Error('Plan de cuentas incompleto');
        if (code !== '1102') {
            await db.query(`INSERT INTO flujo_caja(fecha,tipo,categoria,concepto,monto,
                metodo_pago,referencia_documento,usuarioid,estado)
                VALUES(current_date,$1,$2,$3,$4,'PayPal',$5,$6,'Confirmado')`,
                [credit ? 'Ingreso' : 'Egreso', label, label + ' ' + ref, dollars(debit || credit), capture, user]);
        }
    }
}

async function settle(db, row, payment) {
    const { usuarioid: user, cotizacion: q, orden } = row;
    const fee = payment.fee ?? q.estimatedFee;
    if (!Number.isSafeInteger(fee) || fee < 0 || fee > q.total) throw Error('Comisión inválida');
    // subtotal conserva el total final para informes y pedidos históricos.
    const { rows: [sale] } = await db.query(`
        INSERT INTO venta(usuarioid,nventa,subtotal,enviotitulo,envioprecio,estadoid,transaccion,
            cupon,nota,direccionid,fecha,subtotal_productos,descuento_total,comision_pasarela)
        VALUES ($1,$2,$3,$4,$5,(SELECT estadoid FROM estado_venta WHERE nombre='Procesando'),
            $6,$7,'',$8,now(),$9,$10,$11) RETURNING ventaid,nventa`,
        [user, 'NVENTA-' + orden, dollars(q.total), q.envio_titulo, dollars(q.shipping), payment.id,
            q.cupon || null, q.direccionid, dollars(q.subtotal), dollars(q.discount), dollars(fee)]);
    for (const line of q.lines) {
        await db.query(`INSERT INTO detalleventa(ventaid,usuarioid,productoid,cantidad,subtotal)
            VALUES ($1,$2,$3,$4,$5)`, [sale.ventaid, user, line.productoid, line.cantidad, dollars(line.amount)]);
        await db.query('UPDATE producto SET nventas=COALESCE(nventas,0)+1 WHERE productoid=$1', [line.productoid]);
        await db.query(`DELETE FROM carrito WHERE carritoid=$1 AND usuarioid=$2 AND cantidad=$3`,
            [line.carritoid, user, line.cantidad]);
    }
    if (q.promo) {
        await db.query(`INSERT INTO promocion_uso(promocionid,usuarioid,ventaid,monto_descuento,fecha_uso)
            VALUES($1,$2,$3,$4,now())`, [q.promo, user, sale.ventaid, dollars(q.discount + q.freeShipping)]);
        await db.query('UPDATE promocion SET usos_actuales=COALESCE(usos_actuales,0)+1 WHERE promocionid=$1', [q.promo]);
    }
    await accounting(db, sale, user, q, payment.id, fee);
    await db.query(`UPDATE pago_orden SET estado='pagada', captura=$2, ventaid=$3,revision=revision OR $4 WHERE orden=$1`,
        [orden,payment.id,sale.ventaid,payment.fee == null]);
    await db.query('DELETE FROM reserva_producto WHERE orden=$1', [orden]);
    return { ventaid: sale.ventaid, usuarioid: user, total_pagar: q.total / 100, nueva: true };
}

module.exports = settle;
