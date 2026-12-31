# Admin web (React + Vite): the admin console

## Setup

Requires Node.js 20+, the backend running, and an admin account (see `../backend-api/README.md`).

```powershell
npm install
```

## Configure

Optional in local. `admin-ui/.env` (gitignored) holds one variable, `APP_CONFIG`, a JSON object:

```powershell
Copy-Item .env.example .env
```

- `api_proxy_target`: where the dev server sends admin API calls (default `http://localhost:9090`).
- `api_url`: admin API address for a production build. The Docker build takes the `VITE_ADMIN_API_URL` build arg instead.

Add the console's address to the backend's `admin.console_origins`.

## Run

```powershell
npm run dev
```

Opens on `http://localhost:1002`. Sign in with your admin email, then your authenticator app.
Production build: `npm run build` (output in `dist/`).
