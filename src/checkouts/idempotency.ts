import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';

export interface CanonicalCheckoutPayload {
  productId: string;
  quantity: number;
  deliveryPincode: string;
  deliveryCity: string;
  deliveryState: string;
}

export function hashCheckoutPayload(payload: CanonicalCheckoutPayload): string {
  const canonical = JSON.stringify({
    productId: payload.productId,
    quantity: payload.quantity,
    deliveryPincode: payload.deliveryPincode.trim(),
    deliveryCity: payload.deliveryCity.trim(),
    deliveryState: payload.deliveryState.trim(),
  });

  return createHash('sha256').update(canonical).digest('hex');
}

export function resolveIdempotencyKey(headerKey?: string, bodyKey?: string): string {
  const normalizedHeader = headerKey?.trim();
  const normalizedBody = bodyKey?.trim();

  if (normalizedHeader && normalizedBody && normalizedHeader !== normalizedBody) {
    throw new BadRequestException(
      'Idempotency-Key header and body idempotencyKey must match when both are provided',
    );
  }

  const resolved = normalizedHeader || normalizedBody;
  if (!resolved) {
    throw new BadRequestException(
      'An idempotency key is required via Idempotency-Key header or idempotencyKey body field',
    );
  }

  return resolved;
}
