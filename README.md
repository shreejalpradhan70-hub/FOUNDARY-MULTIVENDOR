# Foundry E-commerce

Full-stack multi-vendor ecommerce application with React/Vite and Express/MongoDB.

## Project structure

- `frontend/` - customer, vendor, and admin React application
- `server/` - Express REST API and MongoDB models
- `Web looks/` - design references

## Local development

### Backend

```bash
cd server
cp .env.example .env
npm install
npm run dev
```

Set `MONGO_URI`, `JWT_SECRET`, and `JWT_REFRESH_SECRET` in `server/.env`.

### Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

## Production checks

```bash
cd frontend && npm test && npm run lint && npm run build
cd ../server && npm test
```

In production, use long random JWT secrets, an HTTPS frontend URL, a reachable MongoDB instance, and a shared Redis instance for rate limiting.

Never commit real credentials. Rotate any secret that has been exposed.

For Docker Compose, provide `CLIENT_URL`, `JWT_SECRET`, and
`JWT_REFRESH_SECRET` through the shell or a local, untracked `.env` file.
Compose deliberately refuses to start without these values. Use separate,
random secrets for each environment.

## Deploy to Render and Vercel

The API is configured as a Render Blueprint in `render.yaml`; the Vite SPA is
configured by `frontend/vercel.json`.

1. Create a production MongoDB database and database user. Configure its network
   access to permit connections from the Render service.
2. In Render, create a Blueprint from this repository and provide `MONGO_URI`
   and `CLIENT_URL` when prompted. Set `CLIENT_URL` to the exact HTTPS origin
   Vercel will serve, with no path or trailing slash (for example,
   `https://your-project.vercel.app`). The Blueprint generates separate JWT
   secrets and exposes `/health` as its readiness check.
3. In Vercel, import the repository and set the project root to `frontend`.
   Set `VITE_API_URL` to the Render API URL ending in `/api`, such as
   `https://foundry-api.onrender.com/api`. This is a build-time setting, so
   redeploy Vercel after changing it. The CSP uses the origin of this same URL.
4. If the storefront is also served from another exact origin (such as a custom
   domain), add it to Render's comma-separated `ADDITIONAL_ALLOWED_ORIGINS`.
   Only add origins you control. Vercel previews for other project names are
   not trusted by default; use a separate staging backend for preview builds.
5. Check `https://<render-service>.onrender.com/health` returns `200` and
   reports `"database":"connected"`, then verify the deployed storefront can
   load products and make authenticated requests.

The Render service requires `NODE_ENV`, `MONGO_URI`, `CLIENT_URL`,
`JWT_SECRET`, and `JWT_REFRESH_SECRET`; the Blueprint sets or generates these.
For admin access, use Render Shell and the `SEED_ADMIN_*` environment variables
to run `npm run seed:admin` once; remove those bootstrap variables afterward.

Optional production integrations need additional configuration:

- Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and
  `CLOUDINARY_API_SECRET` for image uploads.
- Set `EMAIL_USER` and `EMAIL_PASS` for transactional email.
- Set the Khalti/eSewa credentials on Render and `VITE_KHALTI_PUBLIC_KEY` on
  Vercel before enabling live checkout. Keep payment secrets off the frontend.
- Add `RATE_LIMIT_REDIS_URL` on Render if running multiple API instances so
  rate limits are shared between instances.

Before launch, configure managed-database automated backups and test a restore;
the application does not create database backups itself. Set the real support
email in Admin Settings and confirm transactional email delivery. A canonical
storefront domain is still required before generating a production sitemap.

Do not use the test catalog seeder against the production database. Use a paid,
non-sleeping Render service and a managed MongoDB plan for a production shop;
free instances may sleep and delay the first request.

## Local test catalog

Only run this against an isolated local or test database. It creates an approved
synthetic vendor, an Electronics → Mobile Accessories category tree, and three
published sample products. The operation is repeatable and does not delete data.

```bash
cd server
ENABLE_TEST_CATALOG_SEED=true npm run seed:catalog
```

The seed command refuses to run with `NODE_ENV=production` and requires the
explicit `ENABLE_TEST_CATALOG_SEED=true` opt-in.
# FOUNDARY-MULTIVENDOR
