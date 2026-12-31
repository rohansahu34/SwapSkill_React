# Deploying Skill Swap

The app builds into one Node service: Express serves the React files, and Socket.IO uses the same origin for live updates. SQLite stores profiles, chat messages, and swap requests.

## Run the production container locally

```bash
docker compose up --build
```

Open `http://localhost:3001`. Docker Compose keeps the SQLite file in the `skillswap-data` volume so it survives container restarts.

## Host it on a Docker platform

Create a web service from this repository using the included `Dockerfile`. Enable WebSocket connections and attach persistent writable storage at `/app/data`. Set these environment variables:

```text
NODE_ENV=production
DB_PATH=/app/data/skillswap.sqlite
```

The service listens on the `PORT` environment variable when the host supplies one, or on port `3001` locally. The `/health` route returns a small health response for host checks.

## Authentication and production readiness

The app has account registration, sign-in, server-side sessions, profile ownership, and private message delivery. Passwords are hashed on the server, and production session cookies use `HttpOnly`, `SameSite=Lax`, and `Secure`.

Before inviting real users, add email verification, password recovery, abuse reporting, and backups for the mounted SQLite file. Use HTTPS on the hosting platform.
