const fs = require('node:fs/promises');
const path = require('node:path');
const mysql = require('mysql2/promise');
const mongoose = require('mongoose');
const { createClient } = require('redis');

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'grably',
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE || 'grably',
  timezone: 'Z',
  connectionLimit: 10,
  ssl: process.env.MYSQL_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
});

const redis = process.env.REDIS_URL && createClient({
  url: process.env.REDIS_URL,
  socket: { connectTimeout: 1500, reconnectStrategy: false },
});
if (redis) redis.on('error', () => console.warn('Redis unavailable. Using database checks.'));

async function connect() {
  const schema = await fs.readFile(path.join(__dirname, '../database/schema.sql'), 'utf8');
  for (const command of schema.split(';')) {
    if (command.trim()) await pool.query(command);
  }
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/grably', {
    serverSelectionTimeoutMS: 5000,
  });
  if (redis) await redis.connect().catch(() => {});
}

async function sql(query, parameters = [], connection = pool) {
  const [result] = await connection.execute(query, parameters);
  return result;
}

async function transaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function lockListing(connection, id) {
  // Listing edits and request decisions take the same MySQL row lock.
  await sql('INSERT IGNORE INTO listing_locks (listing_id) VALUES (?)', [id], connection);
  await sql('SELECT listing_id FROM listing_locks WHERE listing_id = ? FOR UPDATE', [id], connection);
}

async function cache(work) {
  if (!redis || !redis.isReady) return null;
  try {
    return await work(redis);
  } catch {
    return null;
  }
}

async function notify(userId, message, link, connection) {
  await sql('INSERT INTO notifications (user_id, message, link) VALUES (?, ?, ?)', [userId, message, link], connection);
}

async function close() {
  if (redis?.isOpen) await redis.quit();
  await mongoose.disconnect();
  await pool.end();
}

module.exports = { connect, close, sql, transaction, lockListing, cache, notify };
