const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const ejs = require('ejs');
const nodemailer = require('nodemailer');
const pool = require('../db/pool');
const { exportarConfiguraciones } = require('../controllers/configuracionController');

test('bcryptjs valida el formato de bcrypt-nodejs con caracteres UTF-8', async () => {
    // Muestra sintética generada con bcrypt-nodejs 0.0.3 antes de la migración.
    const legacy = '$2a$04$W2AsUGgtt29jUa6Lozo5S.5S2mRh5nnu7JDZwcB.Mox3UZlhqp3Lu';
    assert.equal(await bcrypt.compare('Prueba-ñ-2026!', legacy), true);
    assert.equal(await bcrypt.compare('otra clave', legacy), false);
});

test('La exportación CSV conserva las columnas y escapa fórmulas y comillas', async t => {
    t.mock.method(pool, 'query', async () => ({
        rows: [{ clave: 'prueba', valor: '=1+2', nombre: 'Columna, "prueba"' }]
    }));
    const csv = await new Promise((resolve, reject) => exportarConfiguraciones(
        { params: { formato: 'csv' } },
        { setHeader() {}, send: resolve, status: () => ({ json: reject }) }
    ));
    assert.ok(csv.startsWith('clave,valor,tipo,categoria,nombre,descripcion,requerido,fecha_modificacion'));
    assert.ok(csv.includes("prueba,'=1+2,"));
    assert.ok(csv.includes('"Columna, ""prueba"""'));
});

test('EJS y Nodemailer generan la factura sin conexión SMTP', async () => {
    const template = fs.readFileSync(path.join(__dirname, '../mail.html'), 'utf8');
    const html = ejs.render(template, { venta: {
        nombres: 'María', apellidos: 'QA', ventaid: 17, fecha: '2026-01-01',
        detalles: [{ titulo: 'Té <verde>', cantidad: 2, precio: 10 }],
        envioprecio: 16, subtotal: 36
    } });
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const result = await transport.sendMail({
        from: 'tienda@example.test', to: 'cliente@example.test', subject: 'Compra 17', html
    });
    const message = JSON.parse(result.message);
    assert.ok(message.html.includes('Té &lt;verde&gt;'));
    assert.ok(message.html.includes('$36.00'));
});
