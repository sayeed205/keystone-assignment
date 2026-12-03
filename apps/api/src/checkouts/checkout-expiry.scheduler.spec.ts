import { SchedulerRegistry } from '@nestjs/schedule';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DomainEventsService } from '../events/domain-events.service.js';
import { CheckoutExpiryScheduler } from './checkout-expiry.scheduler.js';
import type { CheckoutsService } from './checkouts.service.js';
import type { Clock } from './clock.js';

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
    const expireAbandonedCheckouts = vi
      .fn()
      .mockResolvedValue({ expiredCount: 1, expiredCheckoutIds: ['co-1'] });
    const findPendingAbandoned = vi.fn().mockResolvedValue([
      { id: 'co-pending', expiresAt: new Date(fixedNow.getTime() + 5_000) },
    ]);
    const checkouts = {
      expireAbandonedCheckouts,
      findPendingAbandoned,
    } as unknown as CheckoutsService;

    const registry = new SchedulerRegistry();
    const events = new DomainEventsService();
    const scheduler = new CheckoutExpiryScheduler(checkouts, registry, events, fakeClock, true);

    await scheduler.onApplicationBootstrap();
    expect(expireAbandonedCheckouts).toHaveBeenCalledTimes(1);
    expect(registry.doesExist('timeout', 'checkout-expiry:co-pending')).toBe(true);

    // No polling before 5000ms
    await vi.advanceTimersByTimeAsync(4_999);
    expect(expireAbandonedCheckouts).toHaveBeenCalledTimes(1);

    // Fires exactly at 5000ms
    await vi.advanceTimersByTimeAsync(1);
    expect(expireAbandonedCheckouts).toHaveBeenCalledTimes(2);
    expect(registry.doesExist('timeout', 'checkout-expiry:co-pending')).toBe(false);

    scheduler.onModuleDestroy();
    events.onModuleDestroy();
  });

  it('schedules on abandoned event and cancels timer when resolved early', async () => {
    const expireAbandonedCheckouts = vi
      .fn()
      .mockResolvedValue({ expiredCount: 0, expiredCheckoutIds: [] });
    const findPendingAbandoned = vi.fn().mockResolvedValue([]);
    const checkouts = {
      expireAbandonedCheckouts,
      findPendingAbandoned,
    } as unknown as CheckoutsService;

    const registry = new SchedulerRegistry();
    const events = new DomainEventsService();
    const scheduler = new CheckoutExpiryScheduler(checkouts, registry, events, fakeClock, true);

    await scheduler.onApplicationBootstrap();

    events.notifyCheckoutAbandoned('co-live', new Date(fixedNow.getTime() + 10_000));
    expect(registry.doesExist('timeout', 'checkout-expiry:co-live')).toBe(true);

    events.notifyCheckoutResolved('co-live');
    expect(registry.doesExist('timeout', 'checkout-expiry:co-live')).toBe(false);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(expireAbandonedCheckouts).toHaveBeenCalledTimes(1); // only startup sweep

    scheduler.onModuleDestroy();
    events.onModuleDestroy();
  });

  it('skips scheduling when disabled', async () => {
    const checkouts = {
      expireAbandonedCheckouts: vi.fn(),
      findPendingAbandoned: vi.fn(),
    } as unknown as CheckoutsService;
    const registry = new SchedulerRegistry();
    const events = new DomainEventsService();
    const scheduler = new CheckoutExpiryScheduler(checkouts, registry, events, fakeClock, false);

    await scheduler.onApplicationBootstrap();
    scheduler.scheduleExpiry('co-x', new Date(fixedNow.getTime() + 1000));

    expect(registry.getTimeouts()).toEqual([]);
    events.onModuleDestroy();
  });
});
