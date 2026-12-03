import { ConflictException } from '@nestjs/common';
import type { CheckoutStatus } from '../db/schema.js';

export type ReserveDecision = { action: 'RESERVE' } | { action: 'RETURN_EXISTING' };

export function evaluateReserveTransition(status: CheckoutStatus): ReserveDecision {
  if (status === 'INITIATED') {
    return { action: 'RESERVE' };
  }
  if (status === 'RESERVED') {
    return { action: 'RETURN_EXISTING' };
  }
  throw new ConflictException(`Cannot reserve checkout in status ${status}`);
}

export function assertCanMarkPaymentSuccess(
  status: CheckoutStatus,
  expiresAt: Date | null,
  now: Date,
): void {
  if (status === 'INITIATED') {
    throw new ConflictException('Checkout must reserve stock before payment can succeed');
  }
  if (status === 'RESERVED') {
    return;
  }
  if (status === 'ABANDONED') {
    if (!expiresAt || expiresAt.getTime() <= now.getTime()) {
      throw new ConflictException('Abandoned checkout retry window has expired');
    }
    return;
  }
  throw new ConflictException(`Cannot mark payment succeeded for checkout in status ${status}`);
}

export function assertCanMarkPaymentFailed(
  status: CheckoutStatus,
  expiresAt: Date | null,
  now: Date,
): void {
  if (status === 'RESERVED') {
    return;
  }
  if (status === 'ABANDONED') {
    if (!expiresAt || expiresAt.getTime() <= now.getTime()) {
      throw new ConflictException('Abandoned checkout retry window has expired');
    }
    return;
  }
  throw new ConflictException(`Cannot mark payment failed for checkout in status ${status}`);
}

export function assertCanMarkPaymentAbandoned(status: CheckoutStatus): void {
  if (status !== 'RESERVED') {
    throw new ConflictException(
      `Cannot mark payment user-dropped/abandoned for checkout in status ${status}`,
    );
  }
}
