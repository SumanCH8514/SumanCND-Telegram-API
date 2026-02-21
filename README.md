# SumanCND

SumanCND turns your Telegram account into a private streaming library (Plex/Jellyfin style) using Telegram as the storage backend.

Optional alternative names:

- SumanCND
- Gramfin
- TgStream Vault (recommended)

## Features

- MTProto login via GramJS (API ID/API hash/OTP/password)
- Local encrypted Telegram session storage
- Media scanner across chats/groups/channels
- SQLite index with searchable metadata
- Direct chunked streaming from Telegram with HTTP range support
- TMDB metadata enrichment (user-provided API key)
- Watchlist and playback resume
- React + Tailwind + Video.js UI

## Monorepo Structure

- `backend/` Express + GramJS + SQLite
- `frontend/` React + Tailwind + Video.js

## Requirements

- Node.js 20+
- npm 10+
- Telegram API credentials from https://my.telegram.org
- ffmpeg (required for `.mkv`/`.avi` playback via server transcoding)

## Setup

```bash
npm install
cp backend/.env.example backend/.env
```

Edit `backend/.env`:

- `SUMANCND_SECRET` to a strong random value
- `PORT` if needed
- `FFMPEG_BIN` if ffmpeg is not on PATH (example: `C:\\ffmpeg\\bin\\ffmpeg.exe`)

## Development

```bash
npm run dev
```

- Backend: http://localhost:4000
- Frontend: http://localhost:5173

## Production

```bash
npm run build
npm run start
```

## Privacy Model

- No cloud sync
- No telemetry or analytics
- All media indexing/session/watch data is local
- Telegram API credentials/session are encrypted at rest

## Notes

- Streaming formats are limited by browser codec support.
- `.mkv` and `.avi` are auto-transcoded to browser-compatible MP4 via `/api/transcode/:chatId/:messageId`.
- For heavy libraries, scan in batches using settings.

