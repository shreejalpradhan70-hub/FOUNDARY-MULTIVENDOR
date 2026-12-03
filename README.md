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
