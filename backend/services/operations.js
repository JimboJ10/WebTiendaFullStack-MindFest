const fs = require('node:fs/promises');
const os = require('node:os');
const {report} = require('./securityMonitor');

async function backupStatus(file, now) {
    if (!file) return {state:'off'};
    try {
        const stat = await fs.lstat(file);
        if (!stat.isFile() || stat.size > 2048) throw Error();
        const data = JSON.parse(await fs.readFile(file,'utf8'));
        const time = Date.parse(data.time);
        if (!Number.isFinite(time) || time > now || new Date(time).toISOString() !== data.time) throw Error();
        const external = ['verified','failed','off'].includes(data.external) ? data.external : 'off';
        return {state:now-time > 25*3600000 ? 'stale':'ok',time:data.time,
            inspected:data.inspected === true,external,
            candidates:Number.isSafeInteger(data.candidates) ? data.candidates : 0};
    } catch (error) { return {state:error.code === 'ENOENT' ? 'missing':'invalid'}; }
}

function usage(free,total) {
    if (!Number.isFinite(total) || total<=0 || !Number.isFinite(free) || free<0 || free>total) return null;
    return Math.round(100*(1-free/total));
}

async function sample(pool, shared, env = process.env) {
    const now = Date.now();
    const [backup,disk,postgres,redis] = await Promise.all([
        backupStatus(env.BACKUP_STATUS_FILE,now),
        fs.statfs(__dirname).then(s => usage(s.bavail,s.blocks)).catch(()=>null),
        pool.query({text:'SELECT 1',query_timeout:4000}).then(()=>true,()=>false),
        shared ? shared.ping().then(value=>value==='PONG',()=>false) : null
    ]);
    return {time:new Date(now).toISOString(),disk,memory:usage(os.freemem(),os.totalmem()),postgres,redis,backup};
}

function warnings(send) {
    const incidents = new Map();
    return (data, now = Date.now()) => {
        const conditions = {
            backup_stale:data.backup.state==='stale', backup_missing:data.backup.state==='missing',
            backup_status_invalid:data.backup.state==='invalid', backup_archive_failed:data.backup.external==='failed',
            disk_high:data.disk>=90, memory_high:data.memory>=95, resource_check_failed:data.disk===null || data.memory===null,
            postgres_probe_failed:data.postgres===false, redis_probe_failed:data.redis===false
        };
        for (const [event,active] of Object.entries(conditions)) {
            if (!active) { incidents.delete(event); continue; }
            const incident = incidents.get(event) || {count:0,next:0};
            incidents.set(event,incident);
            if (++incident.count >= (event.startsWith('backup_') ? 1 : 2) && now>=incident.next) {
                incident.next = now+6*3600000;
                send(event);
            }
        }
    };
}

let latest = null;
function start(pool,shared) {
    const evaluate = warnings(report);
    async function tick() {
        try {
            latest = await sample(pool,shared);
            evaluate(latest);
        } catch {
            latest = null;
            report('resource_check_failed');
        } finally { setTimeout(tick,60000).unref(); }
    }
    void tick();
}

function dashboard(req,res) {
    res.setHeader('Cache-Control','private, no-store');
    res.json({health:latest,events:require('./securityMonitor').recentEvents()});
}
module.exports = {backupStatus,usage,sample,warnings,start,dashboard};
