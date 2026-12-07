# Party Queue

A group music listener. One person starts a room, friends join from their own phones and laptops, and every device plays the same song at the same moment. Everyone adds songs, votes on what comes next and chats.

**Team:** Criste Ioan-Paul, Craciunoiu Petru, Burdulea Robert

## What it does

- **Rooms.** Join with a 6-character code or a link. No accounts. A room is deleted after 24 hours without activity.
- **Synced playback.** All devices follow the server's clock and correct themselves when they drift.
- **Shared queue.** Upload MP3, WAV, FLAC, M4A (AAC) or Ogg files, up to 50 MB and 15 minutes each. The song with the most votes plays next.
- **Two kinds of room**, chosen when the room is created:
  - *Host controls*: only the host can pause, skip, seek and pick effects.
  - *Room votes*: pausing, skipping and changing the effect need a majority.
- **Chat.** Messages arrive live, and people who join later see the last 100.
- **Music visualizer.** A city skyline whose buildings rise with the music, from bass on the left to treble on the right.
- **Effects.** Bass boost, Car radio, Underwater, Echo and Stadium. Everyone in the room hears the same one.
- **Bot and AI agent detection** with [Cap](https://trycap.dev/), before anyone can create or join a room.

## Technical stack

| Part | Technology | Used for |
| --- | --- | --- |
| Frontend | React 19, Vite 8 | User interface and build |
| Audio | Web Audio API | Scheduled playback, effects, frequency data for the visualizer |
| Drawing | Canvas, SVG | Visualizer and artwork |
| Backend | Node.js, Express 5 | HTTP API, uploads, serving the page |
| Real time | WebSocket (`ws`) | Room state, chat, clock sync |
| Database | PostgreSQL 17 (`pg`) | Rooms, queue, votes, chat, passed bot checks |
| Uploads | `multer`, `music-metadata` | Receiving files, checking the format, reading title and length |
| Bot detection | Cap (`cap-widget`, `capjs-core`) | Proof of work and automated-browser checks, hosted by our own server |
| Deployment | Docker, Docker Compose | One command starts the app and its database |
| Tests | Node's built-in test runner | Room rules, clock, effects list, security |

## How it works

```
Browser (React)                           Server (Node.js)
  page, uploads, audio files  -- HTTP -->   Express  --> uploads/ (audio files)
  state, votes, chat, clock   <-- WS --->   ws       --> Room (rules, in memory)
  Web Audio player                                   --> PostgreSQL (saved state)
```

**The server decides.** A browser only sends requests such as "skip" or "vote". The server checks them against the room's rules, saves the result and sends the new state to everyone. Rooms survive a server restart because their state is in PostgreSQL.

**Keeping devices in time**

1. Each browser estimates the server's clock, in the style of NTP: it sends a ping, and uses the reply with the shortest round trip.
2. The server never says "play now". It says "this song starts at server time T", with T slightly in the future.
3. Each browser downloads and decodes the song first, then schedules it for exactly T. The next song in the queue is loaded early.
4. Once a second the player compares where it is with where it should be. From 15 ms off, it changes speed by at most 1% until it's back in time. Above 40 ms, it jumps to the right place.

**Sound path:** song → effect → analyser (feeds the visualizer) → volume → speakers. Effects don't delay the main sound, so they don't affect the sync.

## Security

- **Identity.** Each browser keeps a random secret token. Other people only see a shortened hash of it, so nobody can pose as the host.
- **Permissions** are checked on the server. Only people in a room can upload to it or download its songs.
- **Uploads** are checked by content, not by file name, stored under random names and never served as web pages.
- **Injection.** SQL queries use parameters, and React escapes names, titles and chat messages. A Content Security Policy blocks foreign scripts.
- **Other sites** can't open a WebSocket to the server or show the app in a frame.
- **Rate limits** cover new rooms, wrong room codes, uploads, chat, bot checks and WebSocket messages.

### Bot and agent detection

1. The visitor ticks "I'm a person". Cap's widget solves a small proof of work and runs checks inside the browser.
2. Our server verifies the answer, refuses automated browsers and identified AI agents, and issues a token that works once.
3. The page exchanges that token for 24 hours of access. Creating and joining rooms both require it, so calling the API directly doesn't get around the check.

Cap runs entirely on our server, so no visitor data goes to another company. The server's log shows why a visitor was refused; the visitor isn't told.

## Run it

You only need Docker. This builds the app and starts it together with its database:

```
docker compose up -d --build --wait
```

Open http://localhost:3000. `docker compose logs -f app` shows the server's log, and `docker compose down` stops everything. Rooms and songs are kept.

### Joining from other devices

A container can't find out the computer's address on the Wi-Fi, so put it in a file named `.env` next to `docker-compose.yml` and run the command above again. Invite links then work on phones too. On Windows, `ipconfig` shows the address.

```
LAN_ADDRESS=192.168.1.20
```

If phones still can't connect on Windows, check `.wslconfig` in your user folder. With `networkingMode=mirrored`, the WSL firewall blocks incoming connections. Allow this one port from PowerShell as administrator:

```
New-NetFirewallHyperVRule -Name PartyQueue -DisplayName "Party Queue" -Direction Inbound -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts 3000 -Action Allow
```

### Without the app container

For development, use Node.js 22.12 or newer and run only the database in Docker. Stop the app container first with `docker compose stop app`, because both use port 3000.

```
npm install
npm run db
npm run dev
```

`npm run dev` restarts the server and refreshes the page when the code changes. `npm start` runs the finished build instead, and `npm test` runs the tests.

### Settings

With Docker, these go in `.env`. Without it, they are environment variables.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port of the server |
| `LAN_ADDRESS` | found automatically without Docker | Address used in invite links when the host opens the app on localhost |
| `DATABASE_URL` | the Docker database | PostgreSQL connection string, only used without the app container |
| `TRUST_PROXY` | off | Set to `1` only behind a reverse proxy, so limits use the visitor's real address |
| `BOT_CHECK` | on | Set to `off` only for automated tests |

## Project structure

```
client/src/
  Entry.jsx, HumanCheck.jsx   start and join forms, bot check
  Room.jsx, NowPlaying.jsx    the room and its player controls
  Queue.jsx, AddTrack.jsx     queue, votes and uploads
  Chat.jsx, Effects.jsx, Visualizer.jsx
  player.js, clock.js         synced playback
  effects.js                  audio effects
  useRoom.js                  WebSocket connection
server/
  index.js                    HTTP routes and WebSocket messages
  room.js                     rules: queue, votes, permissions
  rooms.js                    open rooms, broadcasting, saving
  humans.js, security.js      bot check, rate limits, headers
  db.js, schema.sql           database
Dockerfile                    builds the page, then a smaller image that runs the server
docker-compose.yml            the app and its database
```

## Known limits

- The app itself speaks plain HTTP. On the public internet it needs a reverse proxy with HTTPS.
- Docker can hide visitors' addresses from the app. They then share the limits on new rooms, wrong codes and bot checks.
- Without accounts, one person can still vote twice by joining from a second browser.
- No bot check stops everything. Cap makes automation harder and more expensive.
- Bluetooth speakers add a delay that browsers don't always report, so they can sound slightly late.
