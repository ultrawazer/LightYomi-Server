# LightYomi Server

Backend server for the LightYomi light novel reader.

## Features

- Plugin-based source system (compatible with LNReader plugins)
- SQLite database for library, history, and settings
- WebSocket support for real-time updates
- Image proxy with caching
- Backup/restore functionality
- Tracker integration (AniList, MyAnimeList)

## Requirements

- Node.js 18+
- npm or pnpm

## Setup

```bash
npm install
npm run build
npm start
```

## Development

```bash
npm run dev
```

Server runs on `http://localhost:3000` by default.

## API Endpoints

| Endpoint | Description |
|----------|-------------|
| `/api/library` | Library management |
| `/api/novel` | Novel details and chapters |
| `/api/source` | Plugin/source management |
| `/api/settings` | User settings |
| `/api/categories` | Category management |
| `/api/history` | Reading history |
| `/api/updates` | New chapter updates |
| `/api/queue` | Download queue |
| `/api/tracker` | Tracker integration |

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Server port |
| `NODE_ENV` | `development` | Environment mode |

## License

MIT
