import { createHash, randomUUID } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { parseFile } from 'music-metadata';
import { WebSocketServer } from 'ws';
import { migrate } from './db.js';
import { RoomError } from './room.js';
import { closeAbandonedRooms, createRoom, getSession, serverNow, UPLOAD_DIR } from './rooms.js';

const PORT = Number(process.env.PORT ?? 3000);
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const MAX_FILE_BYTES = 50 * 1024 * 1024;
// Clients hold the whole decoded track in memory, roughly 20 MB per minute.
const MAX_DURATION_S = 15 * 60;
const HEARTBEAT_MS = 15_000;
const CLEANUP_MS = 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ACTIONS = ['play', 'pause', 'skip', 'seek'];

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

app.get('/api/lan-address', (req, res) => {
  // Connecting a UDP socket sends nothing; it only reveals which interface routes outward.
  const probe = createSocket('udp4');
  const reply = (address) => {
    probe.close();
    res.json({ address });
  };
  probe.once('error', () => reply(null));
  probe.connect(53, '8.8.8.8', () => reply(probe.address().address));
});

app.post('/api/rooms', express.json({ limit: '4kb' }), async (req, res) => {
  const hostId = userIdFrom(req.get('x-user-token'));
  const name = cleanText(req.body?.name, 60);
  const mode = req.body?.mode;
  if (!hostId || !name || !['host', 'vote'].includes(mode)) {
    return res.status(400).json({ error: 'A room needs a name and a control mode.' });
  }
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
  req.session = await getSession(req.params.code);
  if (!req.session || req.session.closed) return res.status(404).json({ error: 'This room no longer exists.' });
  if (!req.session.room.members.has(req.userId)) {
    return res.status(403).json({ error: 'Join the room before adding tracks.' });
  }
  req.session.checkSpace();
  next();
}

app.post('/api/rooms/:code/tracks', requireMember, upload.single('audio'), async (req, res) => {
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

app.get('/api/tracks/:id/audio', (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).end();
  res.sendFile(req.params.id, {
    root: UPLOAD_DIR,
    maxAge: '1h',
    immutable: true,
    // Never let an uploaded file be interpreted as a page on this origin.
    headers: { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' },
  });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use(express.static(DIST));
app.get(['/', '/room/:code'], (req, res) => res.sendFile('index.html', { root: DIST }));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof RoomError) return res.status(409).json({ error: err.message });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Files can be up to 50 MB.' });
  const status = err instanceof multer.MulterError ? 400 : (err.status ?? 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something broke on the server. Try again.' : 'Bad request.' });
});

const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

wss.on('connection', (socket) => {
  let session = null;
  let userId = null;
  let joining = false;
  const send = (message) => socket.send(JSON.stringify(message));

  socket.isAlive = true;
  socket.on('pong', () => (socket.isAlive = true));
  socket.on('error', () => socket.terminate());
  socket.on('close', () => session?.leave(socket));

  async function join(message) {
    if (joining) return;
    joining = true;
    userId = userIdFrom(message.token);
    const name = cleanText(message.name, 30);
    if (!userId || !name) return socket.close();
    const found = await getSession(cleanText(message.code, 6));
    if (socket.readyState !== socket.OPEN) return;
    if (!found || found.closed) {
      send({ type: 'closed', message: 'No room has that code. Check the link with your host.' });
      return socket.close();
    }
    session = found;
    send({ type: 'joined', userId });
    session.join(socket, userId, name);
  }

  socket.on('message', async (data) => {
    const receivedAt = serverNow();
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
const cleanUp = () => closeAbandonedRooms().catch((err) => console.error('Room cleanup failed:', err.message));
cleanUp();
setInterval(cleanUp, CLEANUP_MS);
server.listen(PORT, () => console.log(`Party Queue server on http://localhost:${PORT}`));
