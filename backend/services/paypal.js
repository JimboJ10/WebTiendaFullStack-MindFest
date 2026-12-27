class CheckoutError extends Error {
    constructor(message, status = 409) { super(message); this.status = status; }
}
const fail = (message, status) => { throw new CheckoutError(message, status); };
function config() {
    const { PAYPAL_CLIENT_ID: id, PAYPAL_CLIENT_SECRET: secret, PAYPAL_MERCHANT_ID: merchant,
        PAYPAL_WEBHOOK_ID: webhook, PAYPAL_MODE: mode = 'sandbox' } = process.env;
    if (!id || !secret || !merchant || !webhook || !['sandbox', 'live'].includes(mode) ||
        (mode === 'live' && process.env.NODE_ENV !== 'production')) {
        fail('Pagos temporalmente no disponibles', 503);
    }
    return { id, secret, merchant, webhook, url: mode === 'live'
        ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com' };
}

async function accessToken({id,secret,url}) {
    const token = await fetch(url + '/v1/oauth2/token', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(7000),
        headers: { Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials'
    });
    if (token.status === 401) throw Object.assign(new CheckoutError('PayPal no disponible',503),{code:'invalid_client'});
    if (!token.ok) fail('PayPal no disponible', 503);
    const { access_token } = await token.json();
    if (!access_token) fail('PayPal no disponible', 503);
    return access_token;
}

async function request(path, body, key) {
    const settings = config();
    const {url} = settings;
    const access_token = await accessToken(settings);
    const response = await fetch(url + path, {
        method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(12000),
        headers: { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json',
            Prefer: 'return=representation', ...(key ? { 'PayPal-Request-Id': key } : {}) },
        body: typeof body === 'string' ? body : body ? JSON.stringify(body) : undefined
    });
    if (!response.ok) fail('No se pudo confirmar la operación con PayPal', 502);
    return response.json();
}

const path = '/v2/checkout/orders';
const usd = cents => ({ currency_code: 'USD', value: (cents / 100).toFixed(2) });
async function create(ref, total) {
    const order = await request(path, {
        intent: 'CAPTURE',
        purchase_units: [{ custom_id: ref, amount: usd(total), payee: { merchant_id: config().merchant } }],
        application_context: { shipping_preference: 'NO_SHIPPING' }
    }, ref);
    if (!/^[A-Z0-9]{5,64}$/.test(order.id || '')) fail('Orden inválida', 502);
    return order.id;
}
const get = id => request(path + '/' + encodeURIComponent(id));
const capture = (id, ref) => request(path + '/' + encodeURIComponent(id) + '/capture', {}, 'C-' + ref);

function verifyOrder(order, row) {
    const unit = order.purchase_units?.[0];
    const amountOK = amount => amount?.currency_code === 'USD' && amount.value === usd(row.cotizacion.total).value;
    if (order.id !== row.orden || order.intent !== 'CAPTURE' || order.purchase_units?.length !== 1 ||
        unit.custom_id !== row.referencia || unit.payee?.merchant_id !== config().merchant ||
        !amountOK(unit.amount)) fail('La orden no coincide con la compra');
    const captures = unit.payments?.captures || [];
    if (!captures.length && order.status === 'VOIDED') return { denied: true };
    if (!captures.length && order.status === 'APPROVED') return null;
    const payment = captures[0];
    if (captures.length !== 1 || !amountOK(payment.amount) || !payment.id) fail('Pago no confirmado');
    if (['DECLINED', 'FAILED'].includes(payment.status)) return { denied: true };
    if (order.status !== 'COMPLETED' || payment.status !== 'COMPLETED' || payment.final_capture === false)
        fail('Pago pendiente de confirmación');
    const fee = payment.seller_receivable_breakdown?.paypal_fee;
    if (fee && (fee.currency_code !== 'USD' || !/^\d+(\.\d{1,2})?$/.test(fee.value)))
        fail('Comisión pendiente de revisión');
    return { id: payment.id, fee: fee ? Math.round(Number(fee.value) * 100) : null };
}

async function verifyWebhook(req) {
    const fields = { webhook_id: config().webhook };
    for (const key of ['auth_algo','cert_url','transmission_id','transmission_sig','transmission_time']) {
        const value = req.get('paypal-' + key.replaceAll('_', '-'));
        if (!value || !value.trim() || value.length>4096) fail('Falta la firma', 400);
        fields[key] = value;
    }
    // Express validó el JSON. Conservar el evento original, incluidos espacios y decimales.
    const original = req.paypalBody ?? JSON.stringify(req.body);
    const payload = JSON.stringify(fields).slice(0,-1) + ',"webhook_event":' + original + '}';
    const result = await request('/v1/notifications/verify-webhook-signature', payload);
    if (result.verification_status !== 'SUCCESS') fail('Firma inválida', 403);
}

module.exports = { config, create, get, capture, verifyOrder, verifyWebhook, fail, CheckoutError,
    sandboxToken: (id,secret) => accessToken({id,secret,url:'https://api-m.sandbox.paypal.com'}) };
