const http = require('node:http');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { connect, redisStatus } = require('./database');
const { Listing, Event, Message } = require('./models');
const auth = require('./auth');
const listings = require('./listings');
const requests = require('./requests');
const { attachChat } = require('./chat');
const events = require('./events');
const { admin, impact, backfillOrderClassifications } = require('./impact');
const community = require('./community');

const port = Number(process.env.PORT || 3000);
const localOrigins = ['http://127.0.0.1:5173', 'http://localhost:5173',
  'http://127.0.0.1:' + port, 'http://localhost:' + port];
const origins = process.env.PUBLIC_ORIGIN
  ? process.env.PUBLIC_ORIGIN.split(',').map(origin => origin.trim()) : localOrigins;

function createApp() {
  const app = express();
  if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(cors({
    credentials: true,
    origin: (origin, done) => done(null, origin ? origins.includes(origin) : false),
  }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
        ((req.headers.origin && !origins.includes(req.headers.origin)) || req.headers['sec-fetch-site'] === 'cross-site')) {
      return res.status(403).json({ message: 'This origin is not allowed.' });
    }
    next();
  });
  app.use('/api', morgan((tokens, req, res) => JSON.stringify({
    event: 'http_request',
    method: req.method,
    route: req.route?.path || null,
    status: Number(tokens.status(req, res)) || null,
    durationMs: Number(tokens['response-time'](req, res)) || 0,
  })));
  app.use('/api', express.json({ limit: '32kb' }));
  app.get('/api/health', (req, res) => res.json({ ok: true, redis: redisStatus() }));
  app.use('/api/auth', auth.router);
  app.use('/api/listings', listings.router);
  app.use('/api/requests', requests.router);
  app.use('/api/events', events.router);
  app.get('/api/impact', impact);
  app.use('/api/admin', admin);
  app.use('/api/account', community);
  app.use('/api', (req, res) => res.status(404).json({ message: 'API route not found.' }));
  if (listings.localMedia) app.get('/media/:key', async (req, res) => {
    const key = req.params.key;
    if (!/^[a-f0-9-]{36}\.jpg$/.test(key) ||
        !await Listing.exists({ imageKey: key, status: { $ne: 'withdrawn' }, mediaHidden: { $ne: true } })) return res.sendStatus(404);
    res.sendFile(key, { root: listings.mediaFolder, cacheControl: false, headers: { 'Cache-Control': 'no-store' } });
  });
  app.use('/media', (req, res) => res.sendStatus(404));
  const frontend = path.join(__dirname, '../frontend/dist');
  app.use(express.static(frontend));
  app.get('/{*path}', (req, res) => res.sendFile(path.join(frontend, 'index.html')));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON.' });
    if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Photo exceeds 2 MB.' });
    if (error.name === 'MulterError') return res.status(400).json({ message: 'Upload one camera photo.' });
    if (error.expose && error.status >= 400 && error.status < 600) return res.status(error.status).json({ message: error.message });
    if (error.status === 404) return res.sendStatus(404);
    console.error(JSON.stringify({ event: 'request_failed', code: error.code || error.name }));
    res.status(500).json({ message: 'The server could not complete the request.' });
  });
  return app;
}

async function start() {
  if ((process.env.JWT_SECRET || '').length < 32 || (process.env.LOCATION_SECRET || '').length < 32 ||
      process.env.JWT_SECRET === process.env.LOCATION_SECRET) {
    const error = new Error('Set JWT_SECRET and LOCATION_SECRET to separate secrets of at least 32 characters.');
    error.code = 'INVALID_APP_SECRETS';
    throw error;
  }
  await connect();
  await Promise.all([Listing.init(), Event.init(), Message.init()]);
  await backfillOrderClassifications();
  await auth.setupAdmin();
  await requests.expireListings();
  requests.scheduleExpiry();
  const app = createApp();
  const server = http.createServer(app);
  attachChat(server, origins, app);
  server.on('error', error => {
    console.error('Listen failed:', error.code);
    process.exit(1);
  });
  server.listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log('Grably listening on port ' + server.address().port);
  });
}

if (require.main === module) {
  start().catch(error => {
    console.error(JSON.stringify({ event: 'startup_failed', code: error.code || error.name }));
    if (error.code === 'INVALID_APP_SECRETS') console.error(error.message);
    process.exit(1);
  });
}

module.exports = { createApp, origins };
