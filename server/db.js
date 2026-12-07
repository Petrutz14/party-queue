import { readFile } from 'node:fs/promises';
import pg from 'pg';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgres://party:party@127.0.0.1:5433/party',
});
pool.on('error', (err) => console.error('Database connection lost:', err.message));

export async function migrate() {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
}

export async function insertRoom({ code, name, mode, hostId }) {
  const { rowCount } = await pool.query(
    'INSERT INTO rooms (code, name, mode, host_id) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING',
    [code, name, mode, hostId],
  );
  return rowCount === 1;
}

export async function loadRoom(code) {
  const { rows: [room] } = await pool.query('SELECT * FROM rooms WHERE code = $1', [code]);
  if (!room) return null;
  const { rows: tracks } = await pool.query(
    `SELECT t.*, coalesce(array_agg(v.user_id) FILTER (WHERE v.user_id IS NOT NULL), '{}') AS votes
     FROM tracks t LEFT JOIN votes v ON v.track_id = t.id
     WHERE t.room_code = $1 GROUP BY t.id`,
    [code],
  );
  const { rows: messages } = await pool.query(
    'SELECT id, user_id AS "userId", name, body, sent_at AS "sentAt" FROM messages WHERE room_code = $1 ORDER BY sent_at',
    [code],
  );
  return {
    messages,
    code: room.code,
    name: room.name,
    mode: room.mode,
    hostId: room.host_id,
    effect: room.effect,
    currentTrackId: room.current_track_id,
    playback: { status: room.status, startedAt: room.started_at, position: room.position },
    tracks: tracks.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      duration: t.duration,
      addedBy: t.added_by,
      addedByName: t.added_by_name,
      addedAt: t.added_at,
      votes: new Set(t.votes),
    })),
  };
}

export async function deleteRoom(code) {
  await pool.query('DELETE FROM rooms WHERE code = $1', [code]);
}

export async function touchRooms(codes) {
  await pool.query('UPDATE rooms SET last_active = now() WHERE code = ANY($1)', [codes]);
}

export async function findExpiredRooms(hours) {
  const { rows } = await pool.query(
    'SELECT code FROM rooms WHERE last_active < now() - make_interval(hours => $1)',
    [hours],
  );
  return rows.map((r) => r.code);
}

export async function insertTrack(code, t) {
  await pool.query(
    `INSERT INTO tracks (id, room_code, title, artist, duration, added_by, added_by_name, added_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [t.id, code, t.title, t.artist, t.duration, t.addedBy, t.addedByName, t.addedAt],
  );
}

// One statement, so a crash can't leave a finished track back in the queue.
export async function savePlayback(code, currentTrackId, playback, finishedTrackId) {
  await pool.query(
    `WITH finished AS (DELETE FROM tracks WHERE id = $6)
     UPDATE rooms SET current_track_id = $2, status = $3, started_at = $4, position = $5 WHERE code = $1`,
    [code, currentTrackId, playback.status, playback.startedAt, playback.position, finishedTrackId],
  );
}

export async function saveEffect(code, effect) {
  await pool.query('UPDATE rooms SET effect = $2 WHERE code = $1', [code, effect]);
}

export async function deleteTrack(id) {
  await pool.query('DELETE FROM tracks WHERE id = $1', [id]);
}

export async function setVote(trackId, userId, voted) {
  await pool.query(
    voted
      ? 'INSERT INTO votes (track_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING'
      : 'DELETE FROM votes WHERE track_id = $1 AND user_id = $2',
    [trackId, userId],
  );
}

// Also drops whatever is older than the oldest message the room still shows.
export async function insertMessage(code, m, oldestSentAt) {
  await pool.query(
    `WITH old AS (DELETE FROM messages WHERE room_code = $2 AND sent_at < $7)
     INSERT INTO messages (id, room_code, user_id, name, body, sent_at) VALUES ($1, $2, $3, $4, $5, $6)`,
    [m.id, code, m.userId, m.name, m.body, m.sentAt, oldestSentAt],
  );
}

export async function isHuman(userId) {
  const { rowCount } = await pool.query('SELECT FROM humans WHERE user_id = $1 AND expires_at > now()', [userId]);
  return rowCount === 1;
}

export async function saveHuman(userId, hours) {
  await pool.query(
    `INSERT INTO humans (user_id, expires_at) VALUES ($1, now() + make_interval(hours => $2))
     ON CONFLICT (user_id) DO UPDATE SET expires_at = excluded.expires_at`,
    [userId, hours],
  );
}

export async function forgetExpiredHumans() {
  await pool.query('DELETE FROM humans WHERE expires_at < now()');
}
