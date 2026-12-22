const pool = require('../db/pool');
const bcrypt = require('bcrypt-nodejs');
const { solicitarRestablecimiento, restablecerPassword } = require('./recovery')('tienda');
const saltRounds = 10;

const listarUsuariosConRoles = async(req, res) => {
    try {
        const client = await pool.connect();

        const query = `
            SELECT u.usuarioId, u.dni, u.nombres, u.apellidos, u.email, u.pais, u."fNacimiento", r.nombre AS rol
            FROM usuario u
            JOIN rol_usuario ru ON u.usuarioId = ru.usuarioId
            JOIN rol r ON ru.rolId = r.rolId
        `;
        const result = await client.query(query);
        client.release();
        res.json(result.rows);
    } catch (err) {
        console.error('Error al listar usuarios con roles:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const registerUserAdmin = async(req, res) => {
    const { dni, nombres, apellidos, email, pais, password, telefono, fNacimiento, genero } = req.body;

    if (typeof email !== 'string' || !email.trim() || email.length > 100 ||
        typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
        return res.status(400).json({ error: 'Revisa el correo y la contraseña (mínimo 8 caracteres, máximo 72 bytes)' });
    }

    let client;
    try {
        const hashedPassword = await new Promise((resolve, reject) =>
            bcrypt.hash(password, bcrypt.genSaltSync(saltRounds), null, (err, hash) => err ? reject(err) : resolve(hash)));

        client = await pool.connect();
        await client.query('BEGIN');

        await client.query('SELECT pg_advisory_xact_lock(hashtext(lower($1)))', [email.trim()]);
        const duplicate = await client.query('SELECT 1 FROM usuario WHERE lower(email)=lower($1)', [email.trim()]);
        if (duplicate.rowCount) {
            await client.query('ROLLBACK');
            client.release();
            return res.status(409).json({ error: 'No se pudo registrar la cuenta con los datos indicados' });
        }
        const insertUserQuery = `
            INSERT INTO usuario (dni, nombres, apellidos, email, pais, password, telefono, "fNacimiento", genero)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            RETURNING usuarioId;
        `;
        const values = [dni, nombres, apellidos, email.trim(), pais, hashedPassword, telefono, fNacimiento, genero];
        const result = await client.query(insertUserQuery, values);

        const userId = result.rows[0].usuarioid;

        if (!userId) {
            throw new Error('No se obtuvo el userId al insertar el usuario');
        }

        const insertRoleQuery = `
            INSERT INTO rol_usuario (usuarioId, rolId)
            VALUES ($1, $2);
        `;
        await client.query(insertRoleQuery, [userId, 2]);

        await client.query('COMMIT');
        client.release();

        res.status(201).json({ message: 'Usuario registrado correctamente', result: result.rows[0] });
    } catch (err) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackErr) {
                console.error('Error al revertir la transacción:');
            } finally {
                client.release();
            }
        }
        console.error('Error al registrar usuario:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

const registerUser = async(req, res) => {
    const { dni, nombres, apellidos, email, pais, password, telefono, fNacimiento, genero } = req.body;

    if (typeof email !== 'string' || !email.trim() || email.length > 100 ||
        typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
        return res.status(400).json({ error: 'Revisa el correo y la contraseña (mínimo 8 caracteres, máximo 72 bytes)' });
    }

    let client;
    try {
        const hashedPassword = await new Promise((resolve, reject) =>
            bcrypt.hash(password, bcrypt.genSaltSync(saltRounds), null, (err, hash) => err ? reject(err) : resolve(hash)));

        client = await pool.connect();
        await client.query('BEGIN');

        await client.query('SELECT pg_advisory_xact_lock(hashtext(lower($1)))', [email.trim()]);
        const duplicate = await client.query('SELECT 1 FROM usuario WHERE lower(email)=lower($1)', [email.trim()]);
        if (duplicate.rowCount) {
            await client.query('ROLLBACK');
            client.release();
            return res.status(409).json({ error: 'No se pudo registrar la cuenta con los datos indicados' });
        }
        const insertUserQuery = `
            INSERT INTO usuario (dni, nombres, apellidos, email, pais, password, telefono, "fNacimiento", genero)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            RETURNING usuarioId;
        `;
        const values = [dni, nombres, apellidos, email.trim(), pais, hashedPassword, telefono, fNacimiento, genero];
        const result = await client.query(insertUserQuery, values);

        const userId = result.rows[0].usuarioid;

        if (!userId) {
            throw new Error('No se obtuvo el userId al insertar el usuario');
        }

        const insertRoleQuery = `
            INSERT INTO rol_usuario (usuarioId, rolId)
            VALUES ($1, $2);
        `;
        await client.query(insertRoleQuery, [userId, 1]);

        await client.query('COMMIT');
        client.release();

        res.status(201).json({ message: 'Usuario registrado correctamente', result: result.rows[0] });
    } catch (err) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackErr) {
                console.error('Error al revertir la transacción:');
            } finally {
                client.release();
            }
        }
        console.error('Error al registrar usuario:');
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

module.exports = {
    listarUsuariosConRoles,
    registerUser,
    registerUserAdmin,
    restablecerPassword,
    solicitarRestablecimiento
};