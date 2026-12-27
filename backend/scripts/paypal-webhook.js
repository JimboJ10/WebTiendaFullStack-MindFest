const paypal = require('../services/paypal');
const {types} = require('../services/paypalEvents');
const endpoint = 'https://api-m.sandbox.paypal.com/v1/notifications/webhooks';

function validURL(value) {
    if (!value || !URL.canParse(value)) return false;
    const url = new URL(value);
    return value === url.origin+'/pagos/paypal/webhook' && url.protocol==='https:' &&
        !url.port && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(url.hostname) &&
        !/(^|\.)(local|localhost|test|invalid|example|example\.(com|net|org))$/.test(url.hostname);
}

async function setup(env, register=false, getToken=paypal.sandboxToken, send=fetch) {
    const {PAYPAL_CLIENT_ID:id,PAYPAL_CLIENT_SECRET:secret,PAYPAL_WEBHOOK_URL:url,PAYPAL_WEBHOOK_ID:webhook} = env;
    if (env.PAYPAL_MODE!=='sandbox' || env.NODE_TLS_REJECT_UNAUTHORIZED==='0') return {state:'sandbox_required'};
    if (!id || !secret || !env.PAYPAL_MERCHANT_ID) return {state:'credentials_missing'};
    if ((url || register) && !validURL(url)) return {state:'public_https_url_required'};
    const token = await getToken(id,secret);
    const call = async (suffix='',body) => {
        const response = await send(endpoint+suffix,{
            method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
            headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
            body:body && JSON.stringify(body)
        });
        if (!response.ok) throw Error('PayPal');
        return response.json();
    };
    const {webhooks} = await call();
    if (!Array.isArray(webhooks)) throw Error('PayPal');
    let hook = webhooks.find(h=>webhook ? h.id===webhook : h.url===url);
    if (webhook && (!hook || (url && hook.url!==url))) return {state:'subscription_mismatch'};
    if (!hook && !register) return {state:'subscription_missing',registered:webhooks.length};
    const available = (await call('-event-types')).event_types.map(t=>t.name);
    const required = types.filter(t=>available.includes(t));
    if (!['COMPLETED','PENDING','REFUNDED','REVERSED'].every(t=>required.includes('PAYMENT.CAPTURE.'+t)) ||
        !required.some(t=>/\.(DECLINED|DENIED)$/.test(t))) return {state:'events_unavailable'};
    if (!hook) hook = await call('',{url,event_types:required.map(name=>({name}))});
    if (!validURL(hook.url) || (url && url!==hook.url) || !/^[A-Za-z0-9_-]+$/.test(hook.id || ''))
        return {state:'subscription_mismatch'};
    const enabled = hook.event_types.map(t=>t.name);
    const missing = required.filter(name=>!enabled.includes(name) && !enabled.includes('*'));
    if (missing.length) return {state:'events_missing',missing};
    if (!webhook) return {state:'set_webhook_id',PAYPAL_WEBHOOK_ID:hook.id};
    return {state:'subscription_ready',events:required.length};
}

if (require.main===module) {
    require('dotenv').config({quiet:true,path:require('node:path').resolve(__dirname,'../.env')});
    setup(process.env,process.argv.includes('--register')).then(result=>{
        console.log(JSON.stringify(result));
        if (result.state!=='subscription_ready') process.exitCode=1;
    }).catch(error=>{
        console.error(error.code==='invalid_client' ? 'Sandbox rechazó las credenciales (401). Revisa el cliente y el secreto de la misma aplicación.' :
            'No se pudo consultar o registrar la suscripción de Sandbox.');
        process.exitCode=1;
    });
}
module.exports = {setup,validURL};
