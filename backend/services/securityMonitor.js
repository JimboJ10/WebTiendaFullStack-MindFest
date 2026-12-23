const nodemailer = require('nodemailer');
const { randomUUID } = require('node:crypto');
const { createLogWriter } = require('./securityLog');

// Evitar que el diagnóstico de un fallo de disco vuelva a la misma cola.
const writeFileLog = createLogWriter(process.env, event => console.error(JSON.stringify({
    time:new Date().toISOString(), service:'mindfest', event, alert:true
})));

// Los eventos solo contienen campos controlados por el servidor.
function monitor(write, send, now = Date.now) {
    const windows = new Map();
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
        write(entry);
        if (alert) {
            Promise.resolve().then(() => send(entry)).catch(() =>
                write({ ...entry, event:'alert_delivery_failed' }));
        }
    };
}

function log(item) {
    const line = JSON.stringify(item);
    console.error(line);
    writeFileLog(line);
}

const report = monitor(log, async item => {
    const { EMAIL_USER, EMAIL_PASS, SECURITY_ALERT_EMAIL, NODE_ENV } = process.env;
    if (!SECURITY_ALERT_EMAIL || !EMAIL_USER || !EMAIL_PASS || NODE_ENV === 'test') return;
    const mail = nodemailer.createTransport({
        host:'smtp.gmail.com', port:587, requireTLS:true, connectionTimeout:5000, socketTimeout:10000,
        auth:{ user:EMAIL_USER, pass:EMAIL_PASS }
    });
    await mail.sendMail({ from:EMAIL_USER, to:{ address:SECURITY_ALERT_EMAIL },
        subject:'MindFest · ' + item.event, text: JSON.stringify(item) });
});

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
module.exports = { monitor, report, observe, info };
