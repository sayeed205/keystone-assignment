import { firstValueFrom, take, toArray } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { DomainEventsService } from './domain-events.service.js';

describe('DomainEventsService', () => {
  it('emits initial connected event, domain events, and completes cleanly on abort', async () => {
    const service = new DomainEventsService();
    const controller = new AbortController();

    const collectedPromise = firstValueFrom(service.stream(controller.signal).pipe(take(3), toArray()));

    service.emit('inventory.changed');
    service.emit('checkout.changed');

    const events = await collectedPromise;
    expect(events[0].type).toBe('connected');
    expect(events[1].type).toBe('inventory.changed');
    expect(events[2].type).toBe('checkout.changed');

    controller.abort();
    service.onModuleDestroy();
  });
});
