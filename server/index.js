import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { parseFile } from 'music-metadata';
import { WebSocketServer } from 'ws';
import { forgetExpiredHumans, migrate, saveHuman } from './db.js';
import { BOT_CHECK, isHuman, newChallenge, redeemChallenge, useToken } from './humans.js';
import { RoomError } from './room.js';
import { closeAbandonedRooms, createRoom, getSession, serverNow, UPLOAD_DIR } from './rooms.js';
import { addressOf, isSameOrigin, pagePolicy, RateLimit, securityHeaders } from './security.js';

const PORT = Number(process.env.PORT ?? 3000);
const DIST = new URL('../dist/', import.meta.url);
const MAX_FILE_BYTES = 50 * 1024 * 1024;
// Clients hold the whole decoded track in memory, roughly 20 MB per minute.
const MAX_DURATION_S = 15 * 60;
const MAX_MESSAGE_LENGTH = 300;
const HEARTBEAT_MS = 15_000;
const CLEANUP_MS = 60 * 60 * 1000;
const HUMAN_HOURS = 24;
const JOIN_DEADLINE_MS = 10_000;
const MINUTE_MS = 60_000;
const ACTIONS = ['play', 'pause', 'skip', 'seek'];

// Generous enough for a whole party behind one router.
const limits = {
  newRooms: new RateLimit(20, 10 * MINUTE_MS),
  botChecks: new RateLimit(100, MINUTE_MS),
  wrongCodes: new RateLimit(30, 10 * MINUTE_MS),
  uploads: new RateLimit(40, 10 * MINUTE_MS),
  chat: new RateLimit(8, 10_000),
};
const MAX_SOCKET_MESSAGES = 100;
const SOCKET_WINDOW_MS = 10_000;

// The browser keeps a secret token; everyone else only ever sees its hash.
const userIdFrom = (token) =>
  typeof token === 'string' && /^[0-9a-f]{32}$/.test(token)
    ? createHash('sha256').update(token).digest('hex').slice(0, 24)
    : null;
// Control characters go because Postgres refuses to store NUL, which some ID3 tags contain.
const cleanText = (value, max) =>
  typeof value === 'string' ? value.replace(/\p{Cc}+/gu, ' ').trim().slice(0, max) : '';

// The metadata parser also reads ALAC, WMA, AIFF and others that browsers can't decode.
const isPlayable = ({ container, codec = '' }) =>
  container === 'WAVE'
    ? /^(PCM|IEEE_FLOAT|ALAW|MULAW|EXTENSIBLE)$/.test(codec)
    : /^(FLAC|Opus|Vorbis|AAC|MPEG-4\/AAC|MPEG [\d.]+ Layer 3)/i.test(codec);

const app = express();
app.disable('x-powered-by');
app.use(securityHeaders);

const tooMany = (res, error) => res.status(429).json({ error });
const isLoopback = (address) => /^(::ffff:)?127\.|^::1$/.test(address);

// Wrong codes are counted, so nobody can find a room by trying them all.
async function findSession(code, address) {
  if (limits.wrongCodes.isFull(address)) throw new RoomError('Too many wrong room codes. Wait a few minutes.');
  const session = await getSession(code);
  if (session && !session.closed) return session;
  limits.wrongCodes.take(address);
  return null;
}

app.get('/api/lan-address', (req, res) => {
  // A container can't see the computer's own address, so it has to be told.
  if (process.env.LAN_ADDRESS) return res.json({ address: process.env.LAN_ADDRESS });
  // Only the host's own machine needs it; everyone else already has a working link.
  if (!isLoopback(addressOf(req))) return res.json({ address: null });
  // Connecting a UDP socket sends nothing; it only reveals which interface routes outward.
  const probe = createSocket('udp4');
  const reply = (address) => {
    probe.close();
    res.json({ address });
  };
  probe.once('error', () => reply(null));
  probe.connect(53, '8.8.8.8', () => reply(probe.address().address));
});

// Cap's widget calls the first two by itself, then the page exchanges the token for 24 hours of access.
app.use(['/api/cap', '/api/human'], (req, res, next) =>
  limits.botChecks.take(addressOf(req)) ? next() : tooMany(res, 'Too many tries. Wait a minute.'),
);
app.post('/api/cap/challenge', async (req, res) => res.json(await newChallenge()));
app.post('/api/cap/redeem', express.json({ limit: '256kb' }), async (req, res) => {
  const result = await redeemChallenge(req.body, req.headers);
  res.status(result.success ? 200 : 403).json(result);
});
app.get('/api/human', async (req, res) => {
  const userId = userIdFrom(req.get('x-user-token'));
  res.json({ human: userId !== null && (await isHuman(userId)) });
});
app.post('/api/human', express.json({ limit: '4kb' }), async (req, res) => {
  const userId = userIdFrom(req.get('x-user-token'));
  if (!userId || !useToken(req.body?.token)) {
    return res.status(403).json({ error: 'That check has expired. Please do it again.' });
  }
  await saveHuman(userId, HUMAN_HOURS);
  res.status(204).end();
});

app.post('/api/rooms', express.json({ limit: '4kb' }), async (req, res) => {
  const hostId = userIdFrom(req.get('x-user-token'));
  const name = cleanText(req.body?.name, 60);
  const mode = req.body?.mode;
  if (!hostId || !name || !['host', 'vote'].includes(mode)) {
    return res.status(400).json({ error: 'A room needs a name and a control mode.' });
  }
  if (!(await isHuman(hostId))) return res.status(403).json({ error: "Confirm you're a person first." });
  if (!limits.newRooms.take(addressOf(req))) return tooMany(res, 'Too many new rooms. Wait a few minutes.');
  res.status(201).json({ code: await createRoom({ name, mode, hostId }) });
});

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, done) => done(null, randomUUID()),
  }),
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1, fieldSize: 1024 },
});

async function requireMember(req, res, next) {
  req.userId = userIdFrom(req.get('x-user-token'));
  req.session = await findSession(req.params.code, addressOf(req));
  if (!req.session) return res.status(404).json({ error: 'This room no longer exists.' });
  if (!req.session.room.members.has(req.userId)) return res.status(403).json({ error: 'Join the room first.' });
  next();
}

function checkUpload(req, res, next) {
  req.session.checkSpace();
  if (!limits.uploads.take(req.userId)) return tooMany(res, "You're adding songs too fast. Wait a few minutes.");
  next();
}

app.post('/api/rooms/:code/tracks', requireMember, checkUpload, upload.single('audio'), async (req, res) => {
  const { session, userId, file } = req;
  if (!file) return res.status(400).json({ error: 'Choose an audio file to add.' });
  const reject = async (status, error) => {
    await rm(file.path, { force: true });
    res.status(status).json({ error });
  };

  let metadata;
  try {
    metadata = await parseFile(file.path, { duration: true, skipCovers: true });
  } catch {
    return reject(415, "That file isn't audio we can read. Try MP3, WAV, FLAC or M4A.");
  }
  if (!isPlayable(metadata.format)) {
    return reject(415, "Browsers can't play that format. Try MP3, WAV, FLAC or M4A (AAC).");
  }
  const { duration } = metadata.format;
  if (!(duration > 0)) return reject(415, "We couldn't find any audio in that file.");
  if (duration > MAX_DURATION_S) return reject(413, 'Tracks can be up to 15 minutes long.');

  const member = session.room.members.get(userId);
  if (session.closed || !member) return reject(409, 'You left the room before the upload finished.');

  try {
    await session.addTrack({
      id: file.filename,
      title: cleanText(metadata.common.title, 200) || cleanText(req.body.title, 200) || 'Untitled',
      artist: cleanText(metadata.common.artist, 200),
      duration,
      addedBy: userId,
      addedByName: member.name,
      addedAt: serverNow(),
      votes: new Set(),
    });
  } catch (err) {
    await rm(file.path, { force: true });
    throw err;
  }
  res.status(201).end();
});

app.get('/api/rooms/:code/tracks/:id/audio', requireMember, (req, res) => {
  if (!req.session.room.tracks.has(req.params.id)) return res.status(404).end();
  res.sendFile(req.params.id, {
    root: UPLOAD_DIR,
    cacheControl: false,
    // Never let an uploaded file be interpreted as a page on this origin.
    headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, max-age=3600, immutable' },
  });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.get(['/', '/index.html', '/room/:code'], async (req, res) => {
  const nonce = randomBytes(16).toString('base64');
  const html = await readFile(new URL('index.html', DIST), 'utf8');
  res.set({ 'Content-Security-Policy': pagePolicy(nonce), 'Cache-Control': 'no-store' });
  res.type('html').send(html.replaceAll('__CSP_NONCE__', nonce));
});
app.use(express.static(fileURLToPath(DIST)));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof RoomError) return res.status(409).json({ error: err.message });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Files can be up to 50 MB.' });
  const status = err instanceof multer.MulterError ? 400 : (err.status ?? 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something broke on the server. Try again.' : 'Bad request.' });
});

const server = createServer(app);
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 4096,
  verifyClient: ({ origin, req }) => isSameOrigin(origin, req.headers.host),
});

wss.on('connection', (socket, req) => {
  const address = addressOf(req);
  const messageLimit = { count: 0, since: Date.now() };
  let session = null;
  let userId = null;
  let joining = false;
  const send = (message) => socket.send(JSON.stringify(message));
  const joinDeadline = setTimeout(() => session ?? socket.close(), JOIN_DEADLINE_MS);

  function isFlooding() {
    const now = Date.now();
    if (now - messageLimit.since > SOCKET_WINDOW_MS) Object.assign(messageLimit, { count: 0, since: now });
    messageLimit.count += 1;
    return messageLimit.count > MAX_SOCKET_MESSAGES;
  }

  socket.isAlive = true;
  socket.on('pong', () => (socket.isAlive = true));
  socket.on('error', () => socket.terminate());
  socket.on('close', () => {
    clearTimeout(joinDeadline);
    session?.leave(socket);
  });

  async function join(message) {
    if (joining) return;
    joining = true;
    userId = userIdFrom(message.token);
    const name = cleanText(message.name, 30);
    if (!userId || !name) return socket.close();
    const refuse = (reason) => {
      send({ type: 'closed', message: reason });
      socket.close();
    };
    if (!(await isHuman(userId))) {
      send({ type: 'unverified' });
      return socket.close();
    }
    let found;
    try {
      found = await findSession(cleanText(message.code, 6), address);
    } catch (err) {
      if (err instanceof RoomError) return refuse(err.message);
      throw err;
    }
    if (socket.readyState !== socket.OPEN) return;
    if (!found || found.closed) return refuse('No room has that code. Check the link with your host.');
    session = found;
    send({ type: 'joined', userId });
    session.join(socket, userId, name);
  }

  socket.on('message', async (data) => {
    const receivedAt = serverNow();
    if (isFlooding()) return socket.terminate();
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return socket.close();
    }
    if (message?.type === 'ping') return send({ type: 'pong', t0: message.t0, serverTime: receivedAt });

    try {
      if (message?.type === 'join') return await join(message);
      if (!session || session.closed) return;
      if (message.type === 'vote') session.vote(message.trackId, userId);
      if (message.type === 'remove') session.removeTrack(message.trackId, userId);
      if (message.type === 'effect') session.setEffect(userId, message.effect);
      if (message.type === 'chat') {
        const body = cleanText(message.body, MAX_MESSAGE_LENGTH);
        if (!body) return;
        if (!limits.chat.take(userId)) throw new RoomError("You're sending messages too fast. Wait a few seconds.");
        session.chat(userId, body);
      }
      if (message.type === 'control' && ACTIONS.includes(message.action)) {
        if (message.action === 'seek' && !Number.isFinite(message.position)) return;
        session.control(userId, message);
      }
      if (message.type === 'close' && userId === session.room.hostId) session.close();
    } catch (err) {
      if (err instanceof RoomError) return send({ type: 'error', message: err.message });
      console.error(err);
      socket.close();
    }
  });
});

setInterval(() => {
  for (const socket of wss.clients) {
    if (!socket.isAlive) {
      socket.terminate();
      continue;
    }
    socket.isAlive = false;
    socket.ping();
  }
}, HEARTBEAT_MS);

try {
  await migrate();
} catch (err) {
  console.error(`Can't reach Postgres (${err.code ?? err.message}). Start it with: npm run db`);
  process.exit(1);
}
const cleanUp = () =>
  Promise.all([closeAbandonedRooms(), forgetExpiredHumans()]).catch((err) =>
    console.error('Cleanup failed:', err.message),
  );
cleanUp();
setInterval(cleanUp, CLEANUP_MS);
if (!BOT_CHECK) console.warn('The bot check is OFF. Only use this for automated tests.');
server.listen(PORT, () => console.log(`Party Queue server on http://localhost:${PORT}`));
