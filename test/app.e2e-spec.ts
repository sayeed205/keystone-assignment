import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET / returns service metadata', async () => {
    const res = await request(app.getHttpServer()).get('/').expect(200);
    expect(res.body).toEqual({
      service: 'keystone-inventory-reservation',
      status: 'ok',
      health: '/health',
      playground: '/playground',
    });
  });

  it('GET /health verifies database connectivity', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('GET /playground serves HTML UI', async () => {
    const res = await request(app.getHttpServer()).get('/playground').expect(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('Keystone Inventory Reservation Playground');
  });
});
