# Keystone Web (`@keystone/web`)

Frontend SPA for the Keystone Location-Based Inventory Reservation system, built with Vite, React, TanStack Router, TanStack Query, shadcn/ui (`base-nova`), and real-time updates via Server-Sent Events (`GET /api/events`).

See the root [README.md](../../README.md) for architecture, setup, and test commands.

## Scripts

```bash
pnpm --filter @keystone/web dev    # Start Vite dev server on :5173 (proxies /api -> :3000)
pnpm --filter @keystone/web build  # Type-check and build production bundle to dist/
pnpm --filter @keystone/web lint   # Run Oxlint
```
