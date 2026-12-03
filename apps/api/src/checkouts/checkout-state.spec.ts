import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  assertCanMarkPaymentAbandoned,
  assertCanMarkPaymentFailed,
  assertCanMarkPaymentSuccess,
  evaluateReserveTransition,
} from './checkout-state.js';

describe('checkout state transitions', () => {
  const now = new Date('2026-12-03T12:00:00.000Z');
  const future = new Date('2026-12-03T12:05:00.000Z');
  const past = new Date('2026-12-03T11:59:59.000Z');

  it('allows reserving from INITIATED and treats RESERVED as idempotent replay', () => {
    expect(evaluateReserveTransition('INITIATED')).toEqual({ action: 'RESERVE' });
    expect(evaluateReserveTransition('RESERVED')).toEqual({ action: 'RETURN_EXISTING' });
    expect(() => evaluateReserveTransition('SUCCEEDED')).toThrow(ConflictException);
    expect(() => evaluateReserveTransition('FAILED')).toThrow(ConflictException);
    expect(() => evaluateReserveTransition('ABANDONED')).toThrow(ConflictException);
    expect(() => evaluateReserveTransition('EXPIRED')).toThrow(ConflictException);
  });

  it('requires stock reservation before payment can succeed', () => {
    expect(() => assertCanMarkPaymentSuccess('INITIATED', null, now)).toThrow(
      'Checkout must reserve stock before payment can succeed',
    );
  });

  it('allows payment success from RESERVED or non-expired ABANDONED only', () => {
    expect(() => assertCanMarkPaymentSuccess('RESERVED', null, now)).not.toThrow();
    expect(() => assertCanMarkPaymentSuccess('ABANDONED', future, now)).not.toThrow();
    expect(() => assertCanMarkPaymentSuccess('ABANDONED', past, now)).toThrow(ConflictException);
    expect(() => assertCanMarkPaymentSuccess('ABANDONED', now, now)).toThrow(ConflictException);
    expect(() => assertCanMarkPaymentSuccess('FAILED', null, now)).toThrow(ConflictException);
    expect(() => assertCanMarkPaymentSuccess('EXPIRED', null, now)).toThrow(ConflictException);
    expect(() => assertCanMarkPaymentSuccess('SUCCEEDED', null, now)).toThrow(ConflictException);
  });

  it('allows payment failure from RESERVED or non-expired ABANDONED only', () => {
    expect(() => assertCanMarkPaymentFailed('RESERVED', null, now)).not.toThrow();
    expect(() => assertCanMarkPaymentFailed('ABANDONED', future, now)).not.toThrow();
    expect(() => assertCanMarkPaymentFailed('ABANDONED', past, now)).toThrow(ConflictException);
    expect(() => assertCanMarkPaymentFailed('INITIATED', null, now)).toThrow(ConflictException);
    expect(() => assertCanMarkPaymentFailed('SUCCEEDED', null, now)).toThrow(ConflictException);
  });

  it('allows abandoning only from RESERVED', () => {
    expect(() => assertCanMarkPaymentAbandoned('RESERVED')).not.toThrow();
    expect(() => assertCanMarkPaymentAbandoned('INITIATED')).toThrow(ConflictException);
    expect(() => assertCanMarkPaymentAbandoned('ABANDONED')).toThrow(ConflictException);
    expect(() => assertCanMarkPaymentAbandoned('EXPIRED')).toThrow(ConflictException);
  });
});
