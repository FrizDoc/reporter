const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { Signer } = require('@aws-sdk/rds-signer');

const useIam = (process.env.DB_AUTH || 'iam').toLowerCase() === 'iam';

// All connection settings come from the environment (Terraform / CI / .env).
// Fail fast at startup instead of silently falling back to defaults.
const required = ['PGHOST', 'PGUSER', 'PGDATABASE'];
if (useIam) required.push('AWS_REGION');
else required.push('PGPASSWORD');
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

const host = process.env.PGHOST;
const port = Number(process.env.PGPORT) || 5432;
const user = process.env.PGUSER;

let password;
let ssl;

if (useIam) {
  // RDS IAM auth: a short-lived (15 min) token is used as the password.
  // AWS credentials come from the default provider chain
  // (env vars, ~/.aws profile, EC2/ECS/EKS role, ...).
  const signer = new Signer({
    hostname: host,
    port,
    username: user,
    region: process.env.AWS_REGION,
  });

  // pg calls this for every NEW connection, so each one gets a fresh token.
  // Connections already open stay valid after their token expires.
  password = () => signer.getAuthToken();

  // IAM auth requires SSL. Verify the server against the RDS CA bundle.
  const caPath = process.env.PGSSL_CA_PATH;
  ssl = caPath
    ? { ca: fs.readFileSync(caPath, 'utf8'), rejectUnauthorized: true }
    : { rejectUnauthorized: true };
} else {
  // Plain password auth, e.g. for a local Postgres during development
  password = process.env.PGPASSWORD;
  ssl = process.env.PGSSL === 'true' ? { rejectUnauthorized: true } : false;
}

const pool = new Pool({
  host,
  port,
  user,
  password,
  database: process.env.PGDATABASE,
  ssl,
  max: Number(process.env.PG_POOL_MAX) || 10,
  // Keep connections longer: with IAM auth every new connection costs a token
  // signature plus an IAM check on the RDS side.
  idleTimeoutMillis: Number(process.env.PG_IDLE_TIMEOUT_MS) || 30000,
  connectionTimeoutMillis: Number(process.env.PG_CONNECT_TIMEOUT_MS) || 5000,
});

pool.on('error', (err) => console.error('Idle database client error:', err.message));

// Create tables if they don't exist yet
async function initDb() {
  const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  await pool.query(schema);
}

// Insert the user (or update their name if the email exists) and log the request
async function saveRequest({ name, email, ip, userAgent, snapshot }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO users (name, email)
       VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, updated_at = NOW()
       RETURNING id`,
      [name, email]
    );
    const userId = rows[0].id;
    const req = await client.query(
      `INSERT INTO server_requests (user_id, ip_address, user_agent, server_snapshot)
       VALUES ($1, $2, $3, $4)
       RETURNING id, requested_at`,
      [userId, ip, userAgent, snapshot]
    );
    await client.query('COMMIT');
    return { userId, requestId: req.rows[0].id, requestedAt: req.rows[0].requested_at };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function recentRequests(limit = 20) {
  const { rows } = await pool.query(
    `SELECT r.id, u.name, u.email, r.ip_address, r.user_agent, r.requested_at
       FROM server_requests r
       JOIN users u ON u.id = r.user_id
      ORDER BY r.requested_at DESC
      LIMIT $1`,
    [limit]
  );
  return rows;
}

module.exports = { pool, initDb, saveRequest, recentRequests };
