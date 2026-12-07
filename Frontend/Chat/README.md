# EZone Admin web workspace

This Vite project contains the browser-based moderation Admin workspace at
`/admin.html`. The former student-facing React chat website has been removed;
the supported student application is in `Mobile/`.

## Run locally

Install the existing locked dependencies:

```powershell
npm ci
```

For the isolated emulator Admin workflow, follow [ADMIN.md](ADMIN.md). For the
real Firebase workspace, set `VITE_ADMIN_LOCAL_DEMO=false`, provide
`VITE_ADMIN_BACKEND_URL=https://localhost:7281` and the Firebase Web API key in
the local shell environment, then run:

```powershell
npm run dev
```

Open `http://localhost:3000/admin.html`. The moderator must already have a
verified Firebase account and a server-managed Admin role. A student account
does not receive reviewer access. Never put service credentials, passwords,
or private keys in this frontend or its `.env` files committed to Git.

## Checks

```powershell
node --test src/admin/adminClient.test.js
npm run build
```
