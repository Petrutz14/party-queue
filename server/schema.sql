CREATE TABLE IF NOT EXISTS rooms (
  code             text PRIMARY KEY,
  name             text NOT NULL,
  mode             text NOT NULL CHECK (mode IN ('host', 'vote')),
  host_id          text NOT NULL,
  current_track_id uuid,
  status           text NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'playing', 'paused')),
  started_at       double precision NOT NULL DEFAULT 0,
  position         double precision NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE rooms ADD COLUMN IF NOT EXISTS last_active timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS tracks (
  id            uuid PRIMARY KEY,
  room_code     text NOT NULL REFERENCES rooms (code) ON DELETE CASCADE,
  title         text NOT NULL,
  artist        text NOT NULL,
  duration      double precision NOT NULL,
  added_by      text NOT NULL,
  added_by_name text NOT NULL,
  added_at      double precision NOT NULL
);

CREATE INDEX IF NOT EXISTS tracks_room_code ON tracks (room_code);

CREATE TABLE IF NOT EXISTS votes (
  track_id uuid NOT NULL REFERENCES tracks (id) ON DELETE CASCADE,
  user_id  text NOT NULL,
  PRIMARY KEY (track_id, user_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id        uuid PRIMARY KEY,
  room_code text NOT NULL REFERENCES rooms (code) ON DELETE CASCADE,
  user_id   text NOT NULL,
  name      text NOT NULL,
  body      text NOT NULL,
  sent_at   double precision NOT NULL
);

CREATE INDEX IF NOT EXISTS messages_room_code ON messages (room_code, sent_at);

ALTER TABLE rooms ADD COLUMN IF NOT EXISTS effect text NOT NULL DEFAULT 'none';

-- People who passed the bot check, so that reconnecting doesn't ask them again.
CREATE TABLE IF NOT EXISTS humans (
  user_id text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
