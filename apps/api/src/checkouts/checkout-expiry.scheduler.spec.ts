import { SchedulerRegistry } from '@nestjs/schedule';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Clock } from '../clock.js';
import { CheckoutExpiryScheduler } from './checkout-expiry.scheduler.js';

describe('CheckoutExpiryScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const fixedNow = new Date('2026-12-03T12:00:00.000Z');
  const fakeClock: Clock = { now: () => new Date(fixedNow.getTime()) };

  it('recovers overdue rows on startup and arms exact one-shot timers without polling', async () => {
    const expireDue = vi.fn().mockResolvedValue({ expiredCount: 1, expiredCheckoutIds: ['co-1'] });
    const listPending = vi
      .fn()
      .mockResolvedValue([{ id: 'co-pending', expiresAt: new Date(fixedNow.getTime() + 5_000) }]);

    const registry = new SchedulerRegistry();
    const scheduler = new CheckoutExpiryScheduler(registry, fakeClock);

    await scheduler.initialize({ expireDue, listPending });
    expect(expireDue).toHaveBeenCalledTimes(1);
    expect(registry.doesExist('timeout', 'checkout-expiry:co-pending')).toBe(true);

    // No polling before 5000ms
    await vi.advanceTimersByTimeAsync(4_999);
    expect(expireDue).toHaveBeenCalledTimes(1);

    // Fires exactly at 5000ms
    await vi.advanceTimersByTimeAsync(1);
    expect(expireDue).toHaveBeenCalledTimes(2);
    expect(registry.doesExist('timeout', 'checkout-expiry:co-pending')).toBe(false);

    scheduler.onModuleDestroy();
  });

  it('schedules expiry directly and cancels timer when resolved early', async () => {
    const expireDue = vi.fn().mockResolvedValue({ expiredCount: 0, expiredCheckoutIds: [] });
    const listPending = vi.fn().mockResolvedValue([]);

    const registry = new SchedulerRegistry();
    const scheduler = new CheckoutExpiryScheduler(registry, fakeClock);

    await scheduler.initialize({ expireDue, listPending });

    scheduler.scheduleExpiry('co-live', new Date(fixedNow.getTime() + 10_000));
    expect(registry.doesExist('timeout', 'checkout-expiry:co-live')).toBe(true);

    scheduler.cancelExpiry('co-live');
    expect(registry.doesExist('timeout', 'checkout-expiry:co-live')).toBe(false);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(expireDue).toHaveBeenCalledTimes(1); // only startup sweep

    scheduler.onModuleDestroy();
  });
});
