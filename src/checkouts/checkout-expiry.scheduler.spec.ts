import type { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CheckoutExpiryScheduler,
  EXPIRY_SWEEP_INTERVAL_NAME,
} from './checkout-expiry.scheduler.js';
import type { CheckoutsService } from './checkouts.service.js';

describe('CheckoutExpiryScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function makeConfig(intervalMs?: number): ConfigService {
    return {
      get: vi.fn((key: string) =>
        key === 'EXPIRY_SWEEP_INTERVAL_MS' ? intervalMs : undefined,
      ),
    } as unknown as ConfigService;
  }

  it('registers dynamic interval via SchedulerRegistry and cleans up on destroy', async () => {
    const expireAbandonedCheckouts = vi
      .fn()
      .mockResolvedValue({ expiredCount: 1, expiredCheckoutIds: ['co-1'] });
    const checkouts = { expireAbandonedCheckouts } as unknown as CheckoutsService;
    const registry = new SchedulerRegistry();
    const scheduler = new CheckoutExpiryScheduler(checkouts, registry, makeConfig(1000));

    scheduler.onApplicationBootstrap();
    expect(registry.doesExist('interval', EXPIRY_SWEEP_INTERVAL_NAME)).toBe(true);

    await vi.advanceTimersByTimeAsync(1000);
    expect(expireAbandonedCheckouts).toHaveBeenCalledTimes(1);

    scheduler.onModuleDestroy();
    expect(registry.doesExist('interval', EXPIRY_SWEEP_INTERVAL_NAME)).toBe(false);
  });

  it('does not register an interval when EXPIRY_SWEEP_INTERVAL_MS is 0', () => {
    const checkouts = { expireAbandonedCheckouts: vi.fn() } as unknown as CheckoutsService;
    const registry = new SchedulerRegistry();
    const scheduler = new CheckoutExpiryScheduler(checkouts, registry, makeConfig(0));

    scheduler.onApplicationBootstrap();
    expect(registry.doesExist('interval', EXPIRY_SWEEP_INTERVAL_NAME)).toBe(false);
  });

  it('prevents overlapping sweeps while an earlier sweep is in flight', async () => {
    let resolveSweep!: (value: { expiredCount: number; expiredCheckoutIds: string[] }) => void;
    const pending = new Promise<{ expiredCount: number; expiredCheckoutIds: string[] }>((res) => {
      resolveSweep = res;
    });

    const expireAbandonedCheckouts = vi.fn().mockReturnValueOnce(pending);
    const checkouts = { expireAbandonedCheckouts } as unknown as CheckoutsService;
    const registry = new SchedulerRegistry();
    const scheduler = new CheckoutExpiryScheduler(checkouts, registry);

    const first = scheduler.runSweep();
    const second = scheduler.runSweep();
    expect(expireAbandonedCheckouts).toHaveBeenCalledTimes(1);

    resolveSweep({ expiredCount: 0, expiredCheckoutIds: [] });
    await Promise.all([first, second]);
  });

  it('logs and recovers if expireAbandonedCheckouts throws', async () => {
    const expireAbandonedCheckouts = vi.fn().mockRejectedValue(new Error('db timeout'));
    const checkouts = { expireAbandonedCheckouts } as unknown as CheckoutsService;
    const registry = new SchedulerRegistry();
    const scheduler = new CheckoutExpiryScheduler(checkouts, registry, makeConfig(1000));

    await expect(scheduler.runSweep()).resolves.toBeUndefined();

    // Overlap guard must reset after failure so subsequent sweeps run
    expireAbandonedCheckouts.mockResolvedValueOnce({ expiredCount: 0, expiredCheckoutIds: [] });
    await scheduler.runSweep();
    expect(expireAbandonedCheckouts).toHaveBeenCalledTimes(2);
  });
});
