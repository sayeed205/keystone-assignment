import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { hashCheckoutPayload, resolveIdempotencyKey } from './idempotency.js';

describe('idempotency helpers', () => {
  it('produces identical hashes for equivalent canonical checkout payloads', () => {
    const a = hashCheckoutPayload({
      productId: '11111111-1111-4111-8111-111111111111',
      quantity: 2,
      deliveryPincode: '560001',
      deliveryCity: 'Bengaluru',
      deliveryState: 'Karnataka',
    });

    const b = hashCheckoutPayload({
      productId: '11111111-1111-4111-8111-111111111111',
      quantity: 2,
      deliveryPincode: ' 560001 ',
      deliveryCity: ' Bengaluru ',
      deliveryState: 'Karnataka',
    });

    const changedQty = hashCheckoutPayload({
      productId: '11111111-1111-4111-8111-111111111111',
      quantity: 3,
      deliveryPincode: '560001',
      deliveryCity: 'Bengaluru',
      deliveryState: 'Karnataka',
    });

    expect(a).toBe(b);
    expect(a).not.toBe(changedQty);
  });

  it('resolves key from header or body and rejects missing or conflicting keys', () => {
    expect(resolveIdempotencyKey('key-1', undefined)).toBe('key-1');
    expect(resolveIdempotencyKey(undefined, 'key-2')).toBe('key-2');
    expect(resolveIdempotencyKey('key-1', ' key-1 ')).toBe('key-1');
    expect(() => resolveIdempotencyKey(undefined, undefined)).toThrow(BadRequestException);
    expect(() => resolveIdempotencyKey('key-1', 'key-2')).toThrow(BadRequestException);
  });
});
