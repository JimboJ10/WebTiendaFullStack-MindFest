const { createClient } = require('@redis/client');
const { createHash } = require('node:crypto');
const factor = require('./factor');
const { report } = require('./securityMonitor');

const raw = Symbol('snapshot');
const hash = value => createHash('sha256').update(value).digest('hex');

function sharedState(url, namespace, disconnect) {
    if (!url) return null;
    const prefix = `mf:${namespace}:`;
    const channel = prefix + 'revoke';
    const client = createClient({ url, disableOfflineQueue:true, socket:{ connectTimeout:4000 },
        commandOptions:{ timeout:4000 } });
    const subscriber = client.duplicate();
    const health = require('./serviceHealth')(report, 'redis_unavailable', 'redis_recovered');
    let subscribed = false;
    function checkReady() {
        if (subscribed && client.isReady && subscriber.isReady) health.ready();
    }
    for (const connection of [client, subscriber]) {
        connection.on('error', health.failed);
        connection.on('ready', checkReady);
        connection.on('reconnecting', () => report('redis_reconnecting'));
    }
    const userIndex = id => prefix + 'user:' + id;
    const record = id => prefix + 'state:' + id;
    const counter = id => prefix + 'limit:' + hash(id);
    const sockets = id => prefix + 'sockets:' + id;

    async function run(operation) {
        try {
            if (!client.isReady || !subscriber.isReady) throw Error();
            const value = await operation();
            checkReady();
            return value;
        } catch {
            health.failed();
            throw Object.assign(Error('Servicio temporalmente no disponible'), { status:503 });
        }
    }
    const evaluate = (script, keys, ...args) =>
        run(() => client.eval(script, { keys, arguments:args.map(String) }));

    function decode(id, value) {
        if (!value) return null;
        const state = JSON.parse(factor.decrypt('redis:' + id, value));
        state[raw] = value;
        return state;
    }

    async function put(id, state) {
        const value = factor.encrypt('redis:' + id, JSON.stringify(state));
        const until = Math.min(state.expires, state.idleUntil ?? Infinity);
        await evaluate(`
            redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', ARGV[1])
            redis.call('ZADD', KEYS[2], ARGV[2], ARGV[3])
            redis.call('PEXPIRE', KEYS[2], 86400000)
            return redis.call('SET', KEYS[1], ARGV[4], 'PXAT', ARGV[5])`,
            [record(id), userIndex(state.userId)], Date.now(), state.expires, id, value, until);
        state[raw] = value;
    }

    // No revivir una sesión eliminada ni sobrescribir una actualización concurrente.
    async function save(id, state) {
        const value = factor.encrypt('redis:' + id, JSON.stringify(state));
        const ok = await evaluate(`
            if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
            redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
            return 1`, [record(id)], state[raw], value);
        if (!ok) throw Object.assign(Error('Estado caducado'), {status:409});
        state[raw] = value;
    }

    async function read(id, touchMs = 0) {
        if (!id || !/^[a-f0-9]{64}$/.test(id)) return null;
        const state = decode(id, await run(() => client.get(record(id))));
        if (!state || state.expires <= Date.now()) return null;
        if (touchMs) {
            const until = Math.min(Date.now() + touchMs, state.expires);
            if (!await run(() => client.pExpireAt(record(id), until))) return null;
        }
        return state;
    }

    async function list(userId) {
        const ids = await run(() => client.zRangeByScore(userIndex(userId), Date.now(), '+inf'));
        if (!ids.length) return [];
        const values = await run(() => client.mGet(ids.map(record)));
        const result = [];
        for (const [i, id] of ids.entries()) {
            const state = decode(id, values[i]);
            if (state?.deviceId && state.userId === userId) result.push([id, state]);
        }
        return result;
    }

    async function remove(id) {
        if (!id || !/^[a-f0-9]{64}$/.test(id)) return;
        const state = await read(id);
        if (!state) return;
        await evaluate(`
            redis.call('DEL', KEYS[1], KEYS[2])
            redis.call('ZREM', KEYS[3], ARGV[1])
            return redis.call('PUBLISH', KEYS[4], ARGV[1])`,
            [record(id), sockets(id), userIndex(state.userId), channel], id);
    }

    async function revoke(userId, except) {
        await evaluate(`
            for _,id in ipairs(redis.call('ZRANGE', KEYS[1], 0, -1)) do
                if id ~= ARGV[1] then
                    redis.call('DEL', ARGV[2] .. id, ARGV[3] .. id)
                    redis.call('ZREM', KEYS[1], id)
                    redis.call('PUBLISH', KEYS[2], id)
                end
            end
            return 1`, [userIndex(userId), channel], except || '', record(''), sockets(''));
    }

    async function limit(id, max, ms) {
        const count = await evaluate(`
            local n = redis.call('INCR', KEYS[1])
            if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
            return n`, [counter(id)], ms);
        return count <= max;
    }

    async function lease(id, socketId) {
        return evaluate(`
            if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
            redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', ARGV[1])
            if not redis.call('ZSCORE', KEYS[2], ARGV[2]) and redis.call('ZCARD', KEYS[2]) >= 8 then return 0 end
            redis.call('ZADD', KEYS[2], ARGV[3], ARGV[2])
            redis.call('PEXPIRE', KEYS[2], 75000)
            return 1`, [record(id), sockets(id)], Date.now(), socketId, Date.now()+75000);
    }
    return {
        async connect() {
            let timer;
            try {
                const ready = Promise.all([client.connect(), subscriber.connect()])
                    .then(() => subscriber.subscribe(channel, disconnect));
                const timeout = new Promise((_,reject) => {
                    timer = setTimeout(() => reject(Error('Redis no disponible')), 15000);
                });
                await Promise.race([ready, timeout]);
                subscribed = true;
                checkReady();
            } catch (error) {
                this.close();
                health.failed();
                throw error;
            } finally { clearTimeout(timer); }
        },
        close() {
            subscribed = false;
            for (const c of [subscriber, client]) if (c.isOpen) c.destroy();
        },
        put, save, read, list, remove, revoke, limit, lease,
        ping: async () => {
            if (!client.isReady || !subscriber.isReady || !subscribed) throw Error('Redis no disponible');
            return client.ping();
        },
        release: (id, socketId) => run(() => client.zRem(sockets(id), socketId)),
        reset: id => run(() => client.del(counter(id))),
        exists: id => run(() => client.exists(record(id)))
    };
}

module.exports = sharedState;
