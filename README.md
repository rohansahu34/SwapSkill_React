# Skill Swap

A small React project for sharing skills, finding mutual matches, and arranging a swap.

## Start developing

```bash
npm install
npm run dev
```

Open `http://localhost:5174`. The development command starts Vite and the Socket.IO server together.

## Main features

- Search and filter profiles by skill or availability.
- Create and edit a profile; profiles and conversations are stored in SQLite.
- Save profiles, view your inbox, chat in real time, and see online status.
- Send a swap request and accept or decline requests sent to your profile.
- Register and sign in; profiles and requests are tied to the signed-in account.

## Where things live

- `src/App.jsx` contains the React UI and client-side state.
- `server.js` contains the Express and Socket.IO server and SQLite queries.
- `data/skillswap.sqlite` is the local database. `data/profiles.json` contains fictional Indian demo profiles and is imported on server startup; private local `messages.json` data stays out of Git.
- `DEPLOYMENT.md`, `Dockerfile`, and `docker-compose.yml` describe production setup.
- `render.yaml` configures a free Render demo deployment. Its SQLite data is temporary; see `DEPLOYMENT.md` before using it.

The app is an interview learning project. Authentication uses server-side sessions and hashed passwords; it does not yet include email verification or password recovery.
