const { Pool } = require('pg');
const dotenv = require('dotenv');

dotenv.config({ quiet: true });

const pool = new Pool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    port: process.env.DB_PORT,
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    idle_in_transaction_session_timeout: 30000,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined
});

pool.on('error', () => require('../services/securityMonitor').report('postgres_disconnected'));

module.exports = pool;
