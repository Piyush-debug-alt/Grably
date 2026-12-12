const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { createHash, randomUUID } = require('node:crypto');
const { sql, cache } = require('./database');
const { fail, text } = require('./validation');

const router = express.Router();
const customerRoles = ['donor', 'receiver', 'ngo', 'organiser'];
const cookieName = 'grably_session';
const sessionMs = 12 * 60 * 60 * 1000;
const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.COOKIE_SECURE === 'true' };
const attempts = new Map();
let attemptWindow;

function emailOf(value) {
  const email = text(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email.');
  return email;
}

function passwordOf(value) {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) {
    fail(400, 'Use a password of at least 8 characters and at most 72 bytes.');
  }
  return value;
}

function issueSession(res, user) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const token = jwt.sign({ iat: issuedAt }, process.env.JWT_SECRET, {
    algorithm: 'HS256', subject: String(user.id), issuer: 'grably', expiresIn: sessionMs / 1000, jwtid: randomUUID(),
  });
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionMs });
  return { ...user, sessionExpiresAt: issuedAt * 1000 + sessionMs };
}

function readSession(cookie) {
  const entry = (cookie || '').split(';').find(part => part.trim().startsWith(cookieName + '='));
  if (!entry) fail(401, 'Sign in to continue.');
  const token = entry.trim().slice(cookieName.length + 1);
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, {
      issuer: 'grably', algorithms: ['HS256'],
    });
  } catch {
    fail(401, 'Sign in again.');
  }
  const key = createHash('sha256').update(token).digest('hex');
  return { payload, key };
}

async function userFromCookie(cookie, forSocket = false) {
  const { payload, key } = readSession(cookie);
  const [user] = await sql(`SELECT u.id, u.name, u.email, u.role, u.donor_kind AS donorKind,
    CASE WHEN u.role='ngo' THEN COALESCE(u.ngo_type, 'food_relief') END AS ngoType
    FROM users u WHERE u.id=? AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash=?)`, [Number(payload.sub), key]);
  if (!user) fail(401, 'Sign in again.');
  user.sessionExpiresAt = payload.exp * 1000;
  if (forSocket) user.sessionKey = key;
  return user;
}

async function authenticate(req, res, next) {
  req.user = await userFromCookie(req.headers.cookie);
  next();
}

function allow(...permitted) {
  return (req, res, next) => {
    if (!permitted.includes(req.user.role)) fail(403, 'Your account role cannot perform this action.');
    next();
  };
}

async function limitAuth(req, res, next) {
  const window = Math.floor(Date.now() / 600000);
  const key = 'grably:auth:' + window + ':' + req.ip;
  const result = await cache(client => client.multi().incr(key).expire(key, 600).exec());
  let count = result && result[0];
  if (count === null) {
    if (attemptWindow !== window) attempts.clear();
    attemptWindow = window;
    count = (attempts.get(key) || 0) + 1;
    attempts.set(key, count);
  }
  if (count > 20) fail(429, 'Too many attempts. Try again later.');
  next();
}

router.post('/register', limitAuth, async (req, res) => {
  const input = req.body || {};
  const name = text(input.name, 'Name', 80);
  const email = emailOf(input.email);
  const password = passwordOf(input.password);
  if (input.passwordConfirmation !== undefined && input.passwordConfirmation !== password) {
    fail(400, 'The passwords do not match.');
  }
  if (!customerRoles.includes(input.role)) fail(400, 'Choose a valid account role.');
  const donorKind = input.role === 'donor' ? input.donorKind : null;
  if (input.role === 'donor' && !['household', 'restaurant'].includes(donorKind)) fail(400, 'Choose a donor category.');
  const ngoType = input.role === 'ngo' ? input.ngoType ?? 'food_relief' : null;
  if (input.role === 'ngo' && !['food_relief', 'animal_shelter'].includes(ngoType)) fail(400, 'Choose an NGO organisation type.');
  const hash = await bcrypt.hash(password, 12);
  let result;
  try {
    result = await sql('INSERT INTO users (name, email, password_hash, role, donor_kind, ngo_type) VALUES (?, ?, ?, ?, ?, ?)',
      [name, email, hash, input.role, donorKind, ngoType]);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') fail(409, 'This email is already registered.');
    throw error;
  }
  const user = { id: result.insertId, name, email, role: input.role, donorKind, ngoType };
  res.status(201).json(issueSession(res, user));
});

router.post('/login', limitAuth, async (req, res) => {
  const input = req.body || {};
  const [user] = await sql(`SELECT id, name, email, role, donor_kind AS donorKind, password_hash,
    CASE WHEN role='ngo' THEN COALESCE(ngo_type, 'food_relief') END AS ngoType FROM users WHERE email = ?`,
    [emailOf(input.email)]);
  const password = passwordOf(input.password);
  if (!user || !await bcrypt.compare(password, user.password_hash)) fail(401, 'Incorrect email or password.');
  delete user.password_hash;
  res.json(issueSession(res, user));
});

router.post('/logout', async (req, res) => {
  let session;
  try {
    session = readSession(req.headers.cookie);
  } catch {
    // Clearing an absent, expired or already signed-out cookie is safe.
  }
  if (session) {
    // Store only the fingerprint, until the original JWT expiry.
    await sql('INSERT IGNORE INTO revoked_sessions (token_hash, expires_at) VALUES (?, ?)',
      [session.key, new Date(session.payload.exp * 1000)]);
    req.app.locals.disconnectChatSession?.(session.key);
  }
  res.clearCookie(cookieName, cookieOptions);
  res.status(204).end();
});
router.get('/me', authenticate, (req, res) => res.json(req.user));

async function setupAdmin() {
  if (!process.env.ADMIN_EMAIL && !process.env.ADMIN_PASSWORD) return;
  const email = emailOf(process.env.ADMIN_EMAIL);
  const password = passwordOf(process.env.ADMIN_PASSWORD);
  const [user] = await sql('SELECT role FROM users WHERE email = ?', [email]);
  if (user && user.role !== 'admin') throw new Error('The administrator email belongs to a non-admin account.');
  if (!user) {
    const hash = await bcrypt.hash(password, 12);
    await sql('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      ['Administrator', email, hash, 'admin']);
  }
}

const listingOwner = allow('donor', 'receiver', 'organiser');
const customer = allow(...customerRoles);

async function requireActiveSession(user, connection) {
  if (user.sessionExpiresAt <= Date.now()) fail(401, 'Sign in again.');
  const [revoked] = await sql('SELECT 1 FROM revoked_sessions WHERE token_hash=?', [user.sessionKey], connection);
  if (revoked) fail(401, 'Sign in again.');
}

module.exports = { router, authenticate, allow, listingOwner, customer, customerRoles, userFromCookie, setupAdmin, requireActiveSession };
