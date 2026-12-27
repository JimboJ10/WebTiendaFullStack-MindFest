const { sendAlert, configuration } = require('./alertMail');
const { randomUUID } = require('node:crypto');
const { createLogWriter } = require('./securityLog');
const {eventTitle} = require('./securityEmail');
const history = [];
function remember(item) {
    const operation = item.event === 'admin_operation';
    history.unshift({time:item.time, event:item.event, alert:item.alert,
        title:operation ? item.action : eventTitle(item.event),
        actor:operation && Number.isSafeInteger(item.actorId) ? item.actorId : undefined,
        status:operation ? item.status : undefined, count:item.count});
    if (history.length>100) history.pop();
}
const recentEvents = () => history.map(item=>({...item}));

// Evitar que el diagnóstico de un fallo de disco vuelva a la misma cola.
const cooldownMs = 15 * 60000;
let mailEnv = process.env;
const deliver = item => sendAlert(item, mailEnv);
const reportDisk = monitor(item => {
    remember(item);
    console.error(JSON.stringify(item));
}, deliver, Date.now, cooldownMs);
const writeFileLog = createLogWriter(process.env, event => reportDisk(event));

// Los eventos solo contienen campos controlados por el servidor.
function monitor(write, send, now = Date.now, cooldown = 0) {
    const windows = new Map();
    const nextMail = new Map();
    return (event, threshold = 1, requestId) => {
        const time = now();
        let window = windows.get(event);
        if (!window || time >= window.end) {
            window = { count: 0, end: time + 60000 };
            windows.set(event, window);
        }
        const count = ++window.count;
        const alert = count === threshold;
        if (count !== 1 && !alert && count % 100 !== 0) return;
        const entry = { time: new Date(time).toISOString(), service:'mindfest', event, count, alert };
        if (requestId) entry.requestId = requestId;
        const suppressed = alert && time < (nextMail.get(event) ?? -Infinity);
        if (suppressed) entry.mailSuppressed = true;
        const written = write(entry);
        if (!alert || suppressed) return written;
        nextMail.set(event, time + cooldown);
        const delivery = Promise.resolve().then(() => send(entry)).catch(() => {
            nextMail.delete(event);
            return write({ ...entry, event:'alert_delivery_failed', sourceEvent:event });
        });
        return Promise.all([written, delivery]);
    };
}

function log(item) {
    remember(item);
    const line = JSON.stringify(item);
    console.error(line);
    return writeFileLog(line);
}

const report = monitor(log, deliver, Date.now, cooldownMs);

async function startupFailure(record = report, timeout = 12000) {
    let timer;
    try {
        const expired = new Promise(resolve => {
            timer = setTimeout(() => resolve(false), timeout);
        });
        const finished = Promise.resolve(record('startup_failed')).then(() => true);
        if (!await Promise.race([finished, expired])) info('startup_alert_timeout');
    } finally {
        clearTimeout(timer);
    }
}

function checkAlerts(env = process.env) {
    mailEnv = env;
    if (process.env.NODE_ENV !== 'test' && configuration(env).invalid.length) {
        info('alert_email_unconfigured');
    }
}

function observe(req,res,next) {
    const id = randomUUID();
    res.setHeader('X-Request-Id', id);
    // Un cierre temprano no permite deducir si se completó la escritura.
    function recordOperation(interrupted) {
        const trace = req.adminTrace;
        if (!trace) return;
        delete req.adminTrace;
        log({
            time:new Date().toISOString(), service:'mindfest', event:'admin_operation',
            alert:false, requestId:id, operationId:trace.operationId,
            actorId:req.user?.id, stage:trace.stage, action:trace.action,
            status:interrupted ? null : res.statusCode, interrupted
        });
    }
    const closed = () => recordOperation(true);
    res.once('close', closed);
    res.once('finish', () => {
        res.off('close', closed);
        recordOperation(false);
        if (res.statusCode >= 500) report('http_5xx', 3, id);
        else if (res.statusCode === 429) report('rate_limited', 5, id);
        else if (res.statusCode === 401 && ['/login','/login-cliente'].includes(req.route?.path))
            report('login_failed', 10, id);
        else if (res.statusCode === 403) report('denied', 10, id);
    });
    next();
}
function info(event) {
    log({time:new Date().toISOString(), service:'mindfest', event, alert:false});
}
module.exports = { monitor, report, observe, info, checkAlerts, startupFailure, recentEvents };
