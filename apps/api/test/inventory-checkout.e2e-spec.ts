import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { Test, type TestingModule } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { CLOCK, type Clock } from '../src/clock.js';
import type { Database } from '../src/db/database.js';

class FakeClock implements Clock {
  private current = new Date('2026-12-03T12:00:00.000Z');

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(date: Date): void {
    this.current = new Date(date.getTime());
  }

  advanceMs(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

describe('Location-Based Inventory Reservation (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;
  let fakeClock: FakeClock;

  beforeAll(async () => {
    fakeClock = new FakeClock();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(CLOCK)
      .useValue(fakeClock)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    db = app.get<Database>(getDrizzleToken());
  });

  beforeEach(async () => {
    fakeClock.set(new Date('2026-12-03T12:00:00.000Z'));
    await db.execute(
      sql`TRUNCATE TABLE checkouts, inventory, location_service_zones, locations, products RESTART IDENTITY CASCADE`,
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  async function createProduct(sku: string, name: string) {
    const res = await request(app.getHttpServer())
      .post('/api/products')
      .send({ sku, name })
      .expect(201);
    return res.body as { id: string; sku: string; name: string };
  }

  async function createLocation(input: {
    name: string;
    city: string;
    state: string;
    isActive?: boolean;
    serviceZones?: Array<{ pincode: string; priority: number }>;
  }) {
    const res = await request(app.getHttpServer())
      .post('/api/locations')
      .send(input)
      .expect(201);
    return res.body as { id: string; name: string; city: string; state: string; isActive: boolean };
  }

  async function addStock(productId: string, locationId: string, quantity: number) {
    const res = await request(app.getHttpServer())
      .post('/api/inventory')
      .send({ productId, locationId, quantity })
      .expect(201);
    return res.body as { stock: number; reserved: number; available: number };
  }

  function startCheckout(
    input: {
      productId: string;
      quantity: number;
      deliveryPincode: string;
      deliveryCity: string;
      deliveryState: string;
    },
    idempotencyKey: string,
  ) {
    return request(app.getHttpServer())
      .post('/api/checkouts')
      .set('Idempotency-Key', idempotencyKey)
      .send(input);
  }

  it('checkout reserves stock and reduces available stock; payment before reservation is rejected', async () => {
    const product = await createProduct('SKU-1', 'Mechanical Keyboard');
    const loc = await createLocation({
      name: 'BLR Central',
      city: 'Bengaluru',
      state: 'Karnataka',
      serviceZones: [{ pincode: '560001', priority: 1 }],
    });
    await addStock(product.id, loc.id, 10);

    const created = await startCheckout(
      {
        productId: product.id,
        quantity: 3,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      },
      'idem-reserve-1',
    ).expect(201);

    expect(created.body.status).toBe('INITIATED');
    expect(created.body.locationId).toBeNull();

    // Must reserve stock before payment can succeed
    await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/payment-success`)
      .expect(409);

    const reserved = await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/reserve`)
      .expect(200);

    expect(reserved.body.status).toBe('RESERVED');
    expect(reserved.body.locationId).toBe(loc.id);

    const availability = await request(app.getHttpServer())
      .get(`/api/products/${product.id}/availability`)
      .expect(200);

    expect(availability.body.totalStock).toBe(10);
    expect(availability.body.totalReserved).toBe(3);
    expect(availability.body.available).toBe(7);

    const locInventory = await request(app.getHttpServer())
      .get(`/api/locations/${loc.id}/inventory`)
      .expect(200);
    expect(locInventory.body[0]).toMatchObject({
      stock: 10,
      reserved: 3,
      available: 7,
    });
  });

  it('payment success deducts stock and clears reserved stock', async () => {
    const product = await createProduct('SKU-2', 'USB-C Hub');
    const loc = await createLocation({
      name: 'BLR Central',
      city: 'Bengaluru',
      state: 'Karnataka',
      serviceZones: [{ pincode: '560001', priority: 1 }],
    });
    await addStock(product.id, loc.id, 10);

    const created = await startCheckout(
      {
        productId: product.id,
        quantity: 4,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      },
      'idem-success-1',
    ).expect(201);

    await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/reserve`)
      .expect(200);

    const paid = await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/payment-success`)
      .expect(200);

    expect(paid.body.status).toBe('SUCCEEDED');

    const availability = await request(app.getHttpServer())
      .get(`/api/products/${product.id}/availability`)
      .expect(200);

    expect(availability.body.totalStock).toBe(6);
    expect(availability.body.totalReserved).toBe(0);
    expect(availability.body.available).toBe(6);
  });

  it('payment failure releases reserved stock immediately', async () => {
    const product = await createProduct('SKU-3', 'Monitor Stand');
    const loc = await createLocation({
      name: 'BLR Central',
      city: 'Bengaluru',
      state: 'Karnataka',
    });
    await addStock(product.id, loc.id, 8);

    const created = await startCheckout(
      {
        productId: product.id,
        quantity: 5,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      },
      'idem-fail-1',
    ).expect(201);

    await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/reserve`)
      .expect(200);

    const failed = await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/payment-failure`)
      .expect(200);
    expect(failed.body.status).toBe('FAILED');

    const availability = await request(app.getHttpServer())
      .get(`/api/products/${product.id}/availability`)
      .expect(200);
    expect(availability.body.totalStock).toBe(8);
    expect(availability.body.totalReserved).toBe(0);
    expect(availability.body.available).toBe(8);
  });

  it('user-dropped payment keeps stock reserved before expiry and releases it after expiry', async () => {
    const product = await createProduct('SKU-4', 'Desk Lamp');
    const loc = await createLocation({
      name: 'BLR Central',
      city: 'Bengaluru',
      state: 'Karnataka',
    });
    await addStock(product.id, loc.id, 6);

    const created = await startCheckout(
      {
        productId: product.id,
        quantity: 2,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      },
      'idem-abandon-1',
    ).expect(201);

    await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/reserve`)
      .expect(200);

    const abandoned = await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/payment-abandoned`)
      .send({ retryWindowMs: 60_000 })
      .expect(200);
    expect(abandoned.body.status).toBe('ABANDONED');

    // Before expiry: sweep does nothing, stock stays reserved
    fakeClock.advanceMs(30_000);
    const sweepBefore = await request(app.getHttpServer())
      .post('/api/checkouts/expire')
      .expect(200);
    expect(sweepBefore.body.expiredCount).toBe(0);

    const availBefore = await request(app.getHttpServer())
      .get(`/api/products/${product.id}/availability`)
      .expect(200);
    expect(availBefore.body.totalReserved).toBe(2);
    expect(availBefore.body.available).toBe(4);

    // After expiry: sweep expires checkout and releases stock; late payment is rejected
    fakeClock.advanceMs(30_000);
    const sweepAfter = await request(app.getHttpServer())
      .post('/api/checkouts/expire')
      .expect(200);
    expect(sweepAfter.body.expiredCount).toBe(1);
    expect(sweepAfter.body.expiredCheckoutIds).toEqual([created.body.id]);

    const availAfter = await request(app.getHttpServer())
      .get(`/api/products/${product.id}/availability`)
      .expect(200);
    expect(availAfter.body.totalStock).toBe(6);
    expect(availAfter.body.totalReserved).toBe(0);
    expect(availAfter.body.available).toBe(6);

    await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/payment-success`)
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/payment-failure`)
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/reserve`)
      .expect(409);
  });

  it('location selection prefers lowest-priority matching service zone and does not split stock', async () => {
    const product = await createProduct('SKU-5', 'Webcam');
    const lowStockPrio1 = await createLocation({
      name: 'Zone Prio 1 (Too Low)',
      city: 'Bengaluru',
      state: 'Karnataka',
      serviceZones: [{ pincode: '560001', priority: 1 }],
    });
    const prio3 = await createLocation({
      name: 'Zone Prio 3',
      city: 'Bengaluru',
      state: 'Karnataka',
      serviceZones: [{ pincode: '560001', priority: 3 }],
    });
    const prio2 = await createLocation({
      name: 'Zone Prio 2',
      city: 'Bengaluru',
      state: 'Karnataka',
      serviceZones: [{ pincode: '560001', priority: 2 }],
    });

    await addStock(product.id, lowStockPrio1.id, 2); // cannot fulfill qty 4
    await addStock(product.id, prio3.id, 5);
    await addStock(product.id, prio2.id, 5);

    const created = await startCheckout(
      {
        productId: product.id,
        quantity: 4,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      },
      'idem-loc-sz-1',
    ).expect(201);

    const reserved = await request(app.getHttpServer())
      .post(`/api/checkouts/${created.body.id}/reserve`)
      .expect(200);

    expect(reserved.body.locationId).toBe(prio2.id);
  });

  it('fallback selection chooses same city -> same state -> any active location when no service zone has stock', async () => {
    const product = await createProduct('SKU-6', 'Laptop Sleeve');

    const serviceZoneEmpty = await createLocation({
      name: 'SZ No Stock',
      city: 'Bengaluru',
      state: 'Karnataka',
      serviceZones: [{ pincode: '560001', priority: 1 }],
    });
    const inactiveSameCity = await createLocation({
      name: 'Inactive Same City',
      city: 'Bengaluru',
      state: 'Karnataka',
      isActive: false,
    });
    const sameCity = await createLocation({
      name: 'Same City Fallback',
      city: 'Bengaluru',
      state: 'Karnataka',
    });
    const sameState = await createLocation({
      name: 'Same State Fallback',
      city: 'Mysuru',
      state: 'Karnataka',
    });
    const otherState = await createLocation({
      name: 'Other State Fallback',
      city: 'Mumbai',
      state: 'Maharashtra',
    });

    await addStock(product.id, serviceZoneEmpty.id, 1); // needs 2
    await addStock(product.id, inactiveSameCity.id, 10);
    await addStock(product.id, sameCity.id, 2);
    await addStock(product.id, sameState.id, 2);
    await addStock(product.id, otherState.id, 2);

    const delivery = {
      productId: product.id,
      quantity: 2,
      deliveryPincode: '560001',
      deliveryCity: 'Bengaluru',
      deliveryState: 'Karnataka',
    };

    const c1 = await startCheckout(delivery, 'idem-fb-1').expect(201);
    const r1 = await request(app.getHttpServer()).post(`/api/checkouts/${c1.body.id}/reserve`).expect(200);
    expect(r1.body.locationId).toBe(sameCity.id);

    const c2 = await startCheckout(delivery, 'idem-fb-2').expect(201);
    const r2 = await request(app.getHttpServer()).post(`/api/checkouts/${c2.body.id}/reserve`).expect(200);
    expect(r2.body.locationId).toBe(sameState.id);

    const c3 = await startCheckout(delivery, 'idem-fb-3').expect(201);
    const r3 = await request(app.getHttpServer()).post(`/api/checkouts/${c3.body.id}/reserve`).expect(200);
    expect(r3.body.locationId).toBe(otherState.id);
  });

  it('idempotent checkout retry returns existing checkout without reserving twice and rejects changed payload', async () => {
    const product = await createProduct('SKU-7', 'Mouse Pad');
    const loc = await createLocation({
      name: 'BLR Central',
      city: 'Bengaluru',
      state: 'Karnataka',
    });
    await addStock(product.id, loc.id, 5);

    const payload = {
      productId: product.id,
      quantity: 2,
      deliveryPincode: '560001',
      deliveryCity: 'Bengaluru',
      deliveryState: 'Karnataka',
    };

    const first = await startCheckout(payload, 'idem-retry-1').expect(201);
    const retryCreate = await startCheckout(payload, 'idem-retry-1').expect(201);
    expect(retryCreate.body.id).toBe(first.body.id);

    // Changed payload with same idempotency key is rejected
    await startCheckout({ ...payload, quantity: 3 }, 'idem-retry-1').expect(409);

    // Retrying reserve (sequentially and in parallel) does not double-reserve stock
    const parallelReserves = await Promise.all([
      request(app.getHttpServer()).post(`/api/checkouts/${first.body.id}/reserve`),
      request(app.getHttpServer()).post(`/api/checkouts/${first.body.id}/reserve`),
      request(app.getHttpServer()).post(`/api/checkouts/${first.body.id}/reserve`),
    ]);
    for (const res of parallelReserves) {
      expect(res.status).toBe(200);
      expect(res.body.locationId).toBe(loc.id);
    }

    const avail = await request(app.getHttpServer())
      .get(`/api/products/${product.id}/availability`)
      .expect(200);
    expect(avail.body.totalReserved).toBe(2);
    expect(avail.body.available).toBe(3);
  });

  it('concurrent checkouts never oversell or over-reserve stock', async () => {
    const product = await createProduct('SKU-8', 'Limited Edition Headset');
    const locA = await createLocation({
      name: 'WH A',
      city: 'Bengaluru',
      state: 'Karnataka',
      serviceZones: [{ pincode: '560001', priority: 1 }],
    });
    const locB = await createLocation({
      name: 'WH B',
      city: 'Bengaluru',
      state: 'Karnataka',
      serviceZones: [{ pincode: '560001', priority: 2 }],
    });
    await addStock(product.id, locA.id, 2);
    await addStock(product.id, locB.id, 2);

    // Start 10 parallel checkouts of quantity 1 against total stock = 4
    const createdResponses = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        startCheckout(
          {
            productId: product.id,
            quantity: 1,
            deliveryPincode: '560001',
            deliveryCity: 'Bengaluru',
            deliveryState: 'Karnataka',
          },
          `idem-conc-${idx}`,
        ),
      ),
    );
    expect(createdResponses.every((r) => r.status === 201)).toBe(true);

    // Fire all 10 reserve calls simultaneously
    const reserveResponses = await Promise.all(
      createdResponses.map((r) =>
        request(app.getHttpServer()).post(`/api/checkouts/${r.body.id}/reserve`),
      ),
    );

    const successes = reserveResponses.filter((r) => r.status === 200);
    const conflicts = reserveResponses.filter((r) => r.status === 409);

    expect(successes).toHaveLength(4);
    expect(conflicts).toHaveLength(6);

    const availability = await request(app.getHttpServer())
      .get(`/api/products/${product.id}/availability`)
      .expect(200);

    expect(availability.body.totalStock).toBe(4);
    expect(availability.body.totalReserved).toBe(4);
    expect(availability.body.available).toBe(0);
  });

  it('covers catalog, location status toggling, inventory queries, and validation/404 errors', async () => {
    const p1 = await createProduct('SKU-CAT-1', 'Keyboard');
    const p2 = await createProduct('SKU-CAT-2', 'Mouse');

    // Duplicate SKU -> 409
    await request(app.getHttpServer())
      .post('/api/products')
      .send({ sku: 'SKU-CAT-1', name: 'Duplicate' })
      .expect(409);

    const allProducts = await request(app.getHttpServer()).get('/api/products').expect(200);
    expect(allProducts.body).toHaveLength(2);

    const oneProduct = await request(app.getHttpServer()).get(`/api/products/${p1.id}`).expect(200);
    expect(oneProduct.body.sku).toBe('SKU-CAT-1');

    const missingId = '99999999-9999-4999-8999-999999999999';
    await request(app.getHttpServer()).get(`/api/products/${missingId}`).expect(404);
    await request(app.getHttpServer()).get(`/api/products/${missingId}/availability`).expect(404);

    // Duplicate service zone pincodes -> 400
    await request(app.getHttpServer())
      .post('/api/locations')
      .send({
        name: 'Bad Zones',
        city: 'Bengaluru',
        state: 'Karnataka',
        serviceZones: [
          { pincode: '560001', priority: 1 },
          { pincode: '560001', priority: 2 },
        ],
      })
      .expect(400);

    const loc1 = await createLocation({
      name: 'Hub One',
      city: 'Bengaluru',
      state: 'Karnataka',
      serviceZones: [
        { pincode: '560002', priority: 2 },
        { pincode: '560001', priority: 1 },
      ],
    });
    const loc2 = await createLocation({
      name: 'Hub Two',
      city: 'Chennai',
      state: 'Tamil Nadu',
    });

    const allLocations = await request(app.getHttpServer()).get('/api/locations').expect(200);
    expect(allLocations.body).toHaveLength(2);

    const oneLoc = await request(app.getHttpServer()).get(`/api/locations/${loc1.id}`).expect(200);
    expect(oneLoc.body.serviceZones).toEqual([
      { pincode: '560001', priority: 1 },
      { pincode: '560002', priority: 2 },
    ]);

    await request(app.getHttpServer()).get(`/api/locations/${missingId}`).expect(404);
    await request(app.getHttpServer()).get(`/api/locations/${missingId}/inventory`).expect(404);
    await request(app.getHttpServer())
      .patch(`/api/locations/${missingId}/status`)
      .send({ isActive: false })
      .expect(404);

    // Add stock incrementally (3 + 4 = 7) and verify 404 for unknown product/location
    await addStock(p1.id, loc1.id, 3);
    await addStock(p1.id, loc1.id, 4);
    await addStock(p2.id, loc2.id, 5);

    await request(app.getHttpServer())
      .post('/api/inventory')
      .send({ productId: missingId, locationId: loc1.id, quantity: 1 })
      .expect(404);

    const allInv = await request(app.getHttpServer()).get('/api/inventory').expect(200);
    expect(allInv.body).toHaveLength(2);

    const filteredInv = await request(app.getHttpServer())
      .get(`/api/inventory?productId=${p1.id}&locationId=${loc1.id}`)
      .expect(200);
    expect(filteredInv.body).toHaveLength(1);
    expect(filteredInv.body[0].stock).toBe(7);

    // Deactivating loc1 excludes it from total availability and reservations
    const deactivated = await request(app.getHttpServer())
      .patch(`/api/locations/${loc1.id}/status`)
      .send({ isActive: false })
      .expect(200);
    expect(deactivated.body.isActive).toBe(false);

    const p1Avail = await request(app.getHttpServer())
      .get(`/api/products/${p1.id}/availability`)
      .expect(200);
    expect(p1Avail.body.totalStock).toBe(0);
    expect(p1Avail.body.available).toBe(0);
    expect(p1Avail.body.locations[0].isActive).toBe(false);
    expect(p1Avail.body.locations[0].serviceZones).toEqual([
      { pincode: '560001', priority: 1 },
      { pincode: '560002', priority: 2 },
    ]);
  });

  it('supports retrying abandoned checkouts before expiry, multi-checkout expiry sweeps, and parallel idempotent creates', async () => {
    const p1 = await createProduct('SKU-RET-1', 'Dock');
    const p2 = await createProduct('SKU-RET-2', 'Cable');
    const loc1 = await createLocation({ name: 'WH 1', city: 'Bengaluru', state: 'Karnataka' });
    const loc2 = await createLocation({ name: 'WH 2', city: 'Mumbai', state: 'Maharashtra' });
    await addStock(p1.id, loc1.id, 10);
    await addStock(p2.id, loc2.id, 10);

    const missingId = '99999999-9999-4999-8999-999999999999';
    await request(app.getHttpServer()).get(`/api/checkouts/${missingId}`).expect(404);
    await request(app.getHttpServer()).post(`/api/checkouts/${missingId}/reserve`).expect(404);
    await request(app.getHttpServer()).post(`/api/checkouts/${missingId}/payment-success`).expect(404);
    await request(app.getHttpServer()).post(`/api/checkouts/${missingId}/payment-failure`).expect(404);
    await request(app.getHttpServer()).post(`/api/checkouts/${missingId}/payment-abandoned`).expect(404);

    // Idempotency validation + missing product 404
    await request(app.getHttpServer())
      .post('/api/checkouts')
      .send({
        productId: p1.id,
        quantity: 1,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/checkouts')
      .set('Idempotency-Key', 'key-a')
      .send({
        productId: p1.id,
        quantity: 1,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
        idempotencyKey: 'key-b',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/checkouts')
      .send({
        productId: missingId,
        quantity: 1,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
        idempotencyKey: 'key-missing-prod',
      })
      .expect(404);

    // Parallel identical POST /checkouts using body idempotencyKey
    const parallelCreates = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app.getHttpServer()).post('/api/checkouts').send({
          productId: p1.id,
          quantity: 2,
          deliveryPincode: '560001',
          deliveryCity: 'Bengaluru',
          deliveryState: 'Karnataka',
          idempotencyKey: 'parallel-idem-create',
        }),
      ),
    );
    expect(parallelCreates.every((r) => r.status === 201)).toBe(true);
    const createdIds = new Set(parallelCreates.map((r) => r.body.id as string));
    expect(createdIds.size).toBe(1);

    const cSuccess = parallelCreates[0].body as { id: string };
    await request(app.getHttpServer()).post(`/api/checkouts/${cSuccess.id}/reserve`).expect(200);
    await request(app.getHttpServer())
      .post(`/api/checkouts/${cSuccess.id}/payment-abandoned`)
      .send({ retryWindowMs: 60_000 })
      .expect(200);

    // Payment succeeds on ABANDONED before expiry
    const retriedSuccess = await request(app.getHttpServer())
      .post(`/api/checkouts/${cSuccess.id}/payment-success`)
      .expect(200);
    expect(retriedSuccess.body.status).toBe('SUCCEEDED');

    // Payment fails on ABANDONED before expiry
    const cFail = await startCheckout(
      {
        productId: p1.id,
        quantity: 2,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      },
      'abandon-then-fail',
    ).expect(201);
    await request(app.getHttpServer()).post(`/api/checkouts/${cFail.body.id}/reserve`).expect(200);
    await request(app.getHttpServer())
      .post(`/api/checkouts/${cFail.body.id}/payment-abandoned`)
      .expect(200); // uses default retryWindowMs
    const retriedFail = await request(app.getHttpServer())
      .post(`/api/checkouts/${cFail.body.id}/payment-failure`)
      .expect(200);
    expect(retriedFail.body.status).toBe('FAILED');

    // Multiple abandoned checkouts across locations & products expired together
    const cExp1 = await startCheckout(
      {
        productId: p1.id,
        quantity: 3,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      },
      'exp-multi-1',
    ).expect(201);
    const cExp2 = await startCheckout(
      {
        productId: p2.id,
        quantity: 4,
        deliveryPincode: '400001',
        deliveryCity: 'Mumbai',
        deliveryState: 'Maharashtra',
      },
      'exp-multi-2',
    ).expect(201);
    await request(app.getHttpServer()).post(`/api/checkouts/${cExp1.body.id}/reserve`).expect(200);
    await request(app.getHttpServer()).post(`/api/checkouts/${cExp2.body.id}/reserve`).expect(200);
    await request(app.getHttpServer())
      .post(`/api/checkouts/${cExp1.body.id}/payment-abandoned`)
      .send({ retryWindowMs: 5_000 })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/checkouts/${cExp2.body.id}/payment-abandoned`)
      .send({ retryWindowMs: 5_000 })
      .expect(200);

    fakeClock.advanceMs(5_000);
    const swept = await request(app.getHttpServer()).post('/api/checkouts/expire').expect(200);
    expect(swept.body.expiredCount).toBe(2);

    const listCheckouts = await request(app.getHttpServer()).get('/api/checkouts').expect(200);
    expect(listCheckouts.body).toHaveLength(4);

    const fetched = await request(app.getHttpServer())
      .get(`/api/checkouts/${cSuccess.id}`)
      .expect(200);
    expect(fetched.body.status).toBe('SUCCEEDED');

    // Terminal state guards & INITIATED guards
    await request(app.getHttpServer()).post(`/api/checkouts/${cSuccess.id}/reserve`).expect(409);
    await request(app.getHttpServer()).post(`/api/checkouts/${cSuccess.id}/payment-success`).expect(409);
    await request(app.getHttpServer()).post(`/api/checkouts/${cSuccess.id}/payment-failure`).expect(409);
    await request(app.getHttpServer()).post(`/api/checkouts/${cSuccess.id}/payment-abandoned`).expect(409);

    const initiatedOnly = await startCheckout(
      {
        productId: p1.id,
        quantity: 1,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      },
      'initiated-only-guards',
    ).expect(201);
    await request(app.getHttpServer())
      .post(`/api/checkouts/${initiatedOnly.body.id}/payment-failure`)
      .expect(409);
    await request(app.getHttpServer())
      .post(`/api/checkouts/${initiatedOnly.body.id}/payment-abandoned`)
      .expect(409);

    // Header idempotency key validation (> 255 chars -> 400) and conflict precedence over missing product
    await request(app.getHttpServer())
      .post('/api/checkouts')
      .set('Idempotency-Key', 'x'.repeat(256))
      .send({
        productId: p1.id,
        quantity: 1,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/checkouts')
      .set('Idempotency-Key', 'initiated-only-guards')
      .send({
        productId: missingId,
        quantity: 1,
        deliveryPincode: '560001',
        deliveryCity: 'Bengaluru',
        deliveryState: 'Karnataka',
      })
      .expect(409);
  });
});
