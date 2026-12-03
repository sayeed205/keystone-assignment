import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test, type TestingModule } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import type { Database } from '../src/db/database.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0);
    db = app.get<Database>(getDrizzleToken());
  });

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE TABLE checkouts, inventory, location_service_zones, locations, products RESTART IDENTITY CASCADE`,
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api returns service metadata', async () => {
    const res = await request(app.getHttpServer()).get('/api').expect(200);
    expect(res.body).toEqual({
      service: 'keystone-inventory-reservation',
      status: 'ok',
      health: '/api/health',
    });
  });

  it('GET /api/health verifies database connectivity', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('GET /api/events streams connected event and domain events on mutations', async () => {
    const address = app.getHttpServer().address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected TCP port for SSE test');
    }

    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${address.port}/api/events`, {
      signal: controller.signal,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const reader = res.body?.getReader();
    expect(reader).toBeDefined();
    const decoder = new TextDecoder();

    let buffer = '';
    const readUntil = async (needle: string) => {
      const deadline = Date.now() + 3000;
      while (!buffer.includes(needle)) {
        if (Date.now() > deadline) {
          throw new Error(`Timed out waiting for "${needle}" in SSE stream: ${buffer}`);
        }
        const { value, done } = await reader!.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
    };

    await readUntil('event: connected');

    const prod = await request(app.getHttpServer())
      .post('/api/products')
      .send({ sku: 'SSE-SKU-1', name: 'SSE Product' })
      .expect(201);
    await readUntil('event: catalog.changed');

    const loc = await request(app.getHttpServer())
      .post('/api/locations')
      .send({ name: 'SSE WH', city: 'Bengaluru', state: 'Karnataka' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/inventory')
      .send({ productId: prod.body.id, locationId: loc.body.id, quantity: 5 })
      .expect(201);
    await readUntil('event: inventory.changed');

    const co = await request(app.getHttpServer())
      .post('/api/checkouts')
      .set('Idempotency-Key', 'sse-checkout-1')
      .send({
        productId: prod.body.id,
        quantity: 1,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      })
      .expect(201);
    await readUntil('event: checkout.changed');

    buffer = '';
    await request(app.getHttpServer()).post(`/api/checkouts/${co.body.id}/reserve`).expect(200);
    await readUntil('event: checkout.changed');
    await readUntil('event: inventory.changed');

    controller.abort();
    await reader!.cancel().catch(() => undefined);
  });

  it('expires abandoned checkouts automatically via live exact timer and releases stock', async () => {
    const prod = await request(app.getHttpServer())
      .post('/api/products')
      .send({ sku: 'LIVE-EXP-1', name: 'Live Expiry Item' })
      .expect(201);
    const loc = await request(app.getHttpServer())
      .post('/api/locations')
      .send({ name: 'Live WH', city: 'Bengaluru', state: 'Karnataka' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/inventory')
      .send({ productId: prod.body.id, locationId: loc.body.id, quantity: 5 })
      .expect(201);

    const co = await request(app.getHttpServer())
      .post('/api/checkouts')
      .set('Idempotency-Key', 'live-expiry-timer-1')
      .send({
        productId: prod.body.id,
        quantity: 2,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      })
      .expect(201);

    await request(app.getHttpServer()).post(`/api/checkouts/${co.body.id}/reserve`).expect(200);
    await request(app.getHttpServer())
      .post(`/api/checkouts/${co.body.id}/payment-abandoned`)
      .send({ retryWindowMs: 60 })
      .expect(200);

    // Poll briefly until live SchedulerRegistry timeout releases the reservation
    let status = 'ABANDONED';
    const deadline = Date.now() + 2000;
    while (status === 'ABANDONED' && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 40));
      const res = await request(app.getHttpServer()).get(`/api/checkouts/${co.body.id}`).expect(200);
      status = res.body.status;
    }

    expect(status).toBe('EXPIRED');
    const avail = await request(app.getHttpServer())
      .get(`/api/products/${prod.body.id}/availability`)
      .expect(200);
    expect(avail.body.totalReserved).toBe(0);
    expect(avail.body.available).toBe(5);
  });
});
