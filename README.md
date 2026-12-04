# Keystone — Location-Based Inventory Reservation

A NestJS + PostgreSQL inventory reservation service inside a Turborepo + pnpm workspace, featuring deterministic location selection, strict stock invariants under concurrency, idempotent checkouts, automatic abandoned-session expiry, and an integrated TanStack Router + TanStack Query + shadcn/ui playground served from the same NestJS process.

- **Live Hosted URL:** https://keystone.iahmed.qzz.io *(API base: `https://keystone.iahmed.qzz.io/api`)*
- **Health Check:** https://keystone.iahmed.qzz.io/api/health

---

## Architecture & Workspace Layout

```text
.
├── apps/
│   ├── api/                 # NestJS 12 (SWC) + Drizzle ORM + PostgreSQL + @nestjs/serve-static
│   │   ├── drizzle/         # Versioned SQL migrations
│   │   ├── src/
│   │   │   ├── checkouts/   # State machine, idempotency, locking, exact expiry timers
│   │   │   ├── config/      # Zod environment schema & startup validation
│   │   │   ├── db/          # Drizzle module, schema, relations, PG error helpers
│   │   │   ├── events/      # SSE domain events stream (/api/events)
│   │   │   ├── health/      # DB readiness endpoint (/api/health)
│   │   │   ├── inventory/   # Location selection ranking & atomic stock ledger
│   │   │   ├── locations/   # Warehouse locations & service zone priorities
│   │   │   └── products/    # Product catalog
│   │   └── test/            # Supertest + real Postgres e2e & concurrency tests
│   └── web/                 # Vite + TanStack Router + TanStack Query + shadcn/ui (base-nova)
├── packages/
│   └── contracts/           # Shared Zod schemas & TypeScript contracts (@keystone/contracts)
└── Dockerfile               # 3-stage production build (pnpm + Turbo build + prune -> Node LTS runner)
```

Both `apps/api` and `apps/web` share `@keystone/contracts`: request bodies are validated client-side with the exact same Zod schemas enforced server-side by NestJS 12's `StandardSchemaValidationPipe`. In production, NestJS compiles with **SWC** and serves `apps/web/dist` via `@nestjs/serve-static` (excluding `/api/*`), running as a single process on a single domain and port.

---

## Key Design Decisions & Reasoning

### 1. Persistence Layer: PostgreSQL + Drizzle ORM
- **Why PostgreSQL over SQLite or in-memory maps:**
  - Real multi-connection concurrency with row-level locks (`SELECT ... FOR UPDATE`) and atomic conditional `UPDATE`s.
  - Database-level `CHECK` constraints enforce core invariants even against direct SQL bugs:
    - `stock >= 0`
    - `reserved >= 0`
    - `reserved <= stock` (guarantees `available = stock - reserved >= 0`)
    - `quantity > 0`
  - Survives container restarts and scales cleanly beyond a single process.
- **Why Drizzle ORM:**
  - Explicit SQL transaction primitives (`db.transaction`, `.for('update')`, `onConflictDoNothing`, conditional `UPDATE ... RETURNING *`) without hidden entity-hydration side effects (`save()` overwriting concurrent updates).
  - Plain TypeScript schema types cleanly decoupled from domain modules.

### 2. Concurrency & Locking Strategy
- **Reserving stock (`POST /api/checkouts/:id/reserve`):**
  1. Opens a Postgres transaction and locks the checkout row (`SELECT ... FROM checkouts WHERE id = $1 FOR UPDATE`) so parallel `reserve` calls for the same checkout serialize cleanly; if already `RESERVED`, returns the existing checkout without reserving twice.
  2. Queries active locations holding `(stock - reserved) >= quantity` for the product and ranks candidates via the pure `rankCandidateLocations()` domain module.
  3. Iterates ranked candidates and runs an **atomic conditional update**:
     ```sql
     UPDATE inventory
     SET reserved = reserved + $qty, updated_at = $now
     WHERE product_id = $productId
       AND location_id = $candidateLocationId
       AND (stock - reserved) >= $qty
       AND EXISTS (
         SELECT 1 FROM locations
         WHERE id = inventory.location_id AND is_active = true
       )
     RETURNING *
     ```
     If a concurrent checkout claims or deactivates the top candidate first, `RETURNING` yields 0 rows and the loop falls through cleanly to the next eligible location. This prevents deadlocks and avoids coarse table locks while guaranteeing zero overselling or over-reserving.
- **Payment & expiry transitions:**
  - `payment-success`, `payment-failure`, and `payment-abandoned` lock the checkout row with `FOR UPDATE`, validate the state transition, and atomically update both `inventory` and `checkouts` in the same transaction.
  - `expireAbandonedCheckouts()` locks overdue `ABANDONED` rows deterministically via `SELECT ... WHERE status = 'ABANDONED' AND expires_at <= $now ORDER BY location_id, product_id, id FOR UPDATE`, releases their reservations in that order, and marks them `EXPIRED`. Even across multiple API replicas, Postgres row locks ensure each expired checkout is released at most once without lock-order deadlocks.

### 3. Checkout State Machine
```text
INITIATED ──(reserve)──▶ RESERVED ──(payment-success)──▶ SUCCEEDED (stock -= qty, reserved -= qty)
                            │
                            ├──(payment-failure)──────▶ FAILED    (reserved -= qty)
                            │
                            └──(payment-abandoned)────▶ ABANDONED (keeps reserved until expiresAt)
                                                          │
                                                          ├──(before expiresAt + retry success)──▶ SUCCEEDED
                                                          ├──(before expiresAt + retry failure)──▶ FAILED
                                                          └──(expiresAt <= now + expire sweep)───▶ EXPIRED (reserved -= qty)
```
- Payment before reservation (`INITIATED` → `payment-success`) is rejected with `409 Conflict`.
- Payment retries after `expiresAt` (even before the expiry sweep runs) are rejected with `409 Conflict`.

### 4. Idempotency (`POST /api/checkouts` & `POST /api/checkouts/:id/reserve`)
- `POST /api/checkouts` requires an idempotency key (`Idempotency-Key` header, or `idempotencyKey` in JSON body; rejects if both are sent and disagree).
- Computes a canonical SHA-256 `payloadHash` over `{ productId, quantity, deliveryPincode, deliveryCity, deliveryState }`.
- Inserts with `ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`. If a conflict occurs (including simultaneous `Promise.all` retries), it fetches the committed row:
  - Matching `payloadHash` → returns the existing checkout (`201`).
  - Different `payloadHash` → rejects with `409 Conflict`.

### 5. Location Selection Logic
Implemented as a pure, unit-tested domain function (`rankCandidateLocations`) in `apps/api/src/inventory/location-selection.ts`:
1. Filters to `isActive === true` and `(stock - reserved) >= quantity` (single location must fulfill the full quantity — no splitting across locations).
2. **Tier 1 (Service zone):** Locations serving `deliveryPincode`, sorted by lowest `priority` number first.
3. **Tier 2 (Fallback, only if no service-zone location qualifies):**
   1. Same `city` (case-insensitive, trimmed; prefers matching `state` first on tie)
   2. Same `state`
   3. Any active location
4. Deterministic tie-breakers within the same tier: highest `available` stock, then `locationId` ascending.

### 6. Event-Driven Expiry & Real-Time UI (Zero Polling)
- **Exact expiry timers (`CheckoutExpiryScheduler`):** Instead of polling the database on a fixed interval, abandoning a checkout schedules a targeted one-shot `SchedulerRegistry` timeout for `expiresAt - now` (canceled immediately if payment completes or fails early). On startup, `CheckoutsService.onApplicationBootstrap` sweeps any overdue `ABANDONED` rows and re-arms timers for active ones. `POST /api/checkouts/expire` remains available for deterministic manual/test execution, and the `SELECT ... FOR UPDATE` + status check guarantees multi-instance safety. *(Trade-off: for multi-node scale without in-process timers, `@nestjs/bullmq` delayed jobs keyed by `checkoutId` is the natural drop-in upgrade.)*
- **Server-Sent Events (`GET /api/events`):** Mutations and expiry sweeps push typed domain events (`catalog.changed`, `inventory.changed`, `checkout.changed`) via NestJS `@Sse()` with `@SseSignal()` cleanup and 25s keepalive comments. The React UI subscribes with `EventSource` and invalidates TanStack Query caches only when state actually changes—eliminating frontend polling.

---

## Setup & Running Locally

### Prerequisites
- Node.js `>= 22` (Active LTS) & [pnpm](https://pnpm.io/) `>= 10`
- PostgreSQL `>= 15` (or Docker)

### Option A: Docker Container (Production Single-Process Image)
```bash
# Build the multi-stage image
docker build -t keystone-inventory .

# Run against your PostgreSQL instance
docker run --rm -p 3000:3000 \
  -e DATABASE_URL="postgres://admin:password@host.docker.internal:5432/keystone" \
  keystone-inventory
```
- App + UI Playground: `http://localhost:3000`
- API Base URL: `http://localhost:3000/api`
- Health Check: `http://localhost:3000/api/health`

### Option B: Local Development (with Hot Reload + TanStack Devtools)
1. **Start PostgreSQL** (for example via Docker):
   ```bash
   docker run -d --name keystone-pg \
     -e POSTGRES_DB=keystone \
     -e POSTGRES_USER=admin \
     -e POSTGRES_PASSWORD=password \
     -p 5432:5432 postgres:16-alpine
   ```
2. **Configure environment:**
   ```bash
   cp .env.example .env
   cp apps/api/.env.example apps/api/.env
   ```
3. **Install dependencies and start dev servers** (`contracts` watch + NestJS SWC watch on `:3000` + Vite + TanStack Devtools on `:5173`):
   ```bash
   pnpm install
   pnpm run dev
   ```
   Open `http://localhost:5173` for the Vite dev UI (with `/api` proxied to NestJS `:3000` and unified TanStack Router + TanStack Query Devtools), or build & serve everything from NestJS on `:3000`:
   ```bash
   pnpm run build
   NODE_ENV=production node apps/api/dist/main.js
   ```

---

## Running Tests & Checks

Ensure Postgres is running and `.env` / `apps/api/.env` points `DATABASE_URL` at your database (e2e tests `TRUNCATE` tables between test cases):

```bash
# Unit tests (location selection, expiry scheduler, SSE events, DB errors, clock, env, health)
pnpm run test

# Unit test coverage
pnpm run test:cov

# E2E tests (state machine, idempotency, concurrency, SSE, live expiry) against PostgreSQL
pnpm run test:e2e

# Type-aware lint across API and Web
pnpm run lint

# Full production build (contracts + NestJS SWC + Vite SPA)
pnpm run build
```

---

## API Reference (Base: `/api`)

| Operation | Method & Path | Notes |
| --- | --- | --- |
| Health check | `GET /api/health` | Verifies PostgreSQL connectivity (`SELECT 1`) |
| Realtime events | `GET /api/events` | SSE stream pushing catalog, inventory, and checkout updates |
| Create product | `POST /api/products` | `{ sku, name }` |
| List / get products | `GET /api/products`, `GET /api/products/:id` | |
| Create location | `POST /api/locations` | `{ name, city, state, isActive?, serviceZones?: [{ pincode, priority }] }` |
| List / get / toggle location | `GET /api/locations`, `GET /api/locations/:id`, `PATCH /api/locations/:id/status` | `{ isActive }` |
| Add inventory | `POST /api/inventory` | `{ productId, locationId, quantity }` |
| Query product availability | `GET /api/products/:id/availability` | Returns `totalStock`, `totalReserved`, `available`, and location breakdown |
| Query location inventory | `GET /api/inventory`, `GET /api/locations/:id/inventory` | Optional `?productId=&locationId=` filters |
| Start checkout | `POST /api/checkouts` | Requires `Idempotency-Key` header (or `idempotencyKey` body field) |
| Reserve inventory | `POST /api/checkouts/:id/reserve` | Idempotent; selects single location atomically |
| Payment success | `POST /api/checkouts/:id/payment-success` | Deducts `stock` and clears `reserved` |
| Payment failure | `POST /api/checkouts/:id/payment-failure` | Releases `reserved` immediately |
| Payment user-dropped | `POST /api/checkouts/:id/payment-abandoned` | Optional `{ retryWindowMs }`; keeps stock until `expiresAt` |
| Expire abandoned | `POST /api/checkouts/expire` | Expires past-due `ABANDONED` checkouts and releases `reserved` |
| List / get checkouts | `GET /api/checkouts`, `GET /api/checkouts/:id` | |
