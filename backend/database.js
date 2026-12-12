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
  // Keep legacy account and order records intact.
  const migrations = [
    ['orders', 'approved_at', 'TIMESTAMP NULL DEFAULT NULL'],
    ['orders', 'price', 'DECIMAL(10,2) DEFAULT NULL'],
    ['orders', 'listing_type', "ENUM('donation','sale') DEFAULT NULL"],
    ['orders', 'audience', "ENUM('people','animal_shelters') DEFAULT NULL"],
    ['orders', 'demo', 'BOOLEAN DEFAULT NULL'],
    ['orders', 'needs_sync', 'BOOLEAN NOT NULL DEFAULT TRUE'],
    ['requests', 'terms_hash', 'CHAR(64) DEFAULT NULL'],
    ['users', 'ngo_type', "ENUM('food_relief','animal_shelter') DEFAULT NULL"],
  ];
  for (const [table, column, definition] of migrations) {
    const [columns] = await pool.query('SHOW COLUMNS FROM ' + table + ' LIKE ?', [column]);
    if (!columns.length) {
      try {
        await pool.query('ALTER TABLE ' + table + ' ADD COLUMN ' + column + ' ' + definition);
      } catch (error) {
        if (error.code !== 'ER_DUP_FIELDNAME') throw error;
      }
    }
  }
  const [syncIndex] = await pool.query("SHOW INDEX FROM orders WHERE Key_name='orders_needing_sync'");
  if (!syncIndex.length) {
    try {
      await pool.query('ALTER TABLE orders ADD INDEX orders_needing_sync (needs_sync, id)');
    } catch (error) {
      if (error.code !== 'ER_DUP_KEYNAME') throw error;
    }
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
  // The insert or no-op update takes one exclusive lock until the transaction ends.
  await sql('INSERT INTO listing_locks (listing_id) VALUES (?) ON DUPLICATE KEY UPDATE listing_id=listing_id', [id], connection);
}

async function cache(work) {
  if (!redis || !redis.isReady) return null;
  try {
    return await work(redis);
  } catch {
    return null;
  }
}

function redisStatus() {
  if (!redis) return 'not configured';
  return redis.isReady ? 'connected' : 'unavailable';
}

async function notify(userId, message, link, connection) {
  await sql('INSERT INTO notifications (user_id, message, link) VALUES (?, ?, ?)', [userId, message, link], connection);
}

async function close() {
  if (redis?.isOpen) await redis.quit();
  await mongoose.disconnect();
  await pool.end();
}

module.exports = { connect, close, sql, transaction, lockListing, cache, redisStatus, notify };
