import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../db/database.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('returns ok when database executes SELECT 1', async () => {
    const db = { execute: vi.fn().mockResolvedValue([]) } as unknown as Database;
    const controller = new HealthController(db);

    await expect(controller.check()).resolves.toEqual({ status: 'ok', database: 'up' });
  });

  it('throws ServiceUnavailableException when database query fails', async () => {
    const db = {
      execute: vi.fn().mockRejectedValue(new Error('connection refused')),
    } as unknown as Database;
    const controller = new HealthController(db);

    await expect(controller.check()).rejects.toThrow(ServiceUnavailableException);
  });
});
