require('dotenv').config();
const path = require('path');
const express = require('express');
const { initDb, saveRequest, recentRequests, pool } = require('./db');
const { getServerDetails } = require('./serverInfo');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.set('trust proxy', true); // so req.ip is correct behind nginx etc.
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// Request server details: validates the user, saves them + the request, returns details
app.post('/api/server-details', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();

    if (!name || name.length > 100) {
      return res.status(400).json({ error: 'Name is required (max 100 characters).' });
    }
    if (!EMAIL_RE.test(email) || email.length > 255) {
      return res.status(400).json({ error: 'A valid email is required.' });
    }

    const details = getServerDetails();
    const saved = await saveRequest({
      name,
      email,
      ip: req.ip,
      userAgent: req.get('user-agent') || null,
      snapshot: details,
    });

    res.json({ request: saved, server: details });
  } catch (err) {
    next(err);
  }
});

// List the latest requests (who asked, when, from where)
app.get('/api/requests', async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    res.json(await recentRequests(limit));
  } catch (err) {
    next(err);
  }
});

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'up' });
  } catch {
    res.status(503).json({ status: 'degraded', db: 'down' });
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

initDb()
  .then(() => {
    app.listen(PORT, () => console.log(`Reporter running on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('Failed to initialise database:', err.message);
    process.exit(1);
  });
