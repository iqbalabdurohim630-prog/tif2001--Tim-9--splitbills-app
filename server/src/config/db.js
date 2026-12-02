'use strict';

const { Pool } = require('pg');
const env = require('./env');

/**
 * Supabase/Neon mewajibkan SSL. Parameter ?sslmode=... pada URL dihapus agar
 * pg tidak gagal saat verifikasi self-signed certificate chain.
 *
 * @param {string} databaseUrl
 */
function buildPoolConfig(databaseUrl = '') {
  let connectionString = databaseUrl;
  let host = '';
  try {
    const parsed = new URL(databaseUrl);
    host = parsed.hostname;
    parsed.searchParams.delete('sslmode');
    connectionString = parsed.toString();
  } catch {
    // Biarkan pg melaporkan error URL kosong/tidak valid saat koneksi
  }

  const isLocal = ['', 'localhost', '127.0.0.1', '::1'].includes(host);
  return {
    connectionString,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  };
}

const pool = new Pool(buildPoolConfig(env.DATABASE_URL || ''));

pool.on('error', (err) => {
  // eslint-disable-next-line no-console
  console.error('[db] Unexpected pool error:', err.message);
});

const query = (text, params) => pool.query(text, params);

/**
 * Jalankan beberapa query dalam satu transaksi PostgreSQL.
 * @param {(client: import('pg').PoolClient) => Promise<any>} fn
 */
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction, buildPoolConfig };
