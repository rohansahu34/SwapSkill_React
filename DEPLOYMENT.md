# Deploying Skill Swap

The app builds into one Node service: Express serves the React files, and Socket.IO uses the same origin for live updates. SQLite stores profiles, chat messages, and swap requests.

## Run the production container locally

```bash
docker compose up --build
```

Open `http://localhost:3001`. Docker Compose keeps the SQLite file in the `skillswap-data` volume so it survives container restarts.

## Deploy to Render

The repository includes `render.yaml` so Render can build and run the full app as one web service. In Render, choose **New + → Blueprint**, connect `rohansahu34/SwapSkill_React`, and apply the `swapskill-react` service. Render builds the included Dockerfile; Express serves the React app and Socket.IO uses the same service.

The free web service is suitable for a demo. It can sleep while idle and has an ephemeral filesystem, so the SQLite database and all accounts, profiles, chats, and swap requests can be erased when the service restarts or redeploys. Do not use this free setup for real users or data that must persist. Render's free plan does not support persistent disks.

## Host it on a Docker platform with persistent storage

Create a web service from this repository using the included `Dockerfile`. Enable WebSocket connections and attach persistent writable storage at `/app/data`. Set these environment variables:

```text
NODE_ENV=production
DB_PATH=/app/data/skillswap.sqlite
```

The service listens on the `PORT` environment variable when the host supplies one, or on port `3001` locally. The `/health` route returns a small health response for host checks.

## Authentication and production readiness

The app has account registration, sign-in, server-side sessions, profile ownership, and private message delivery. Passwords are hashed on the server, and production session cookies use `HttpOnly`, `SameSite=Lax`, and `Secure`.

Before inviting real users, add email verification, password recovery, abuse reporting, and backups for the mounted SQLite file. Use HTTPS on the hosting platform.
