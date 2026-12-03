import { z } from 'zod';
import type { CheckoutStatus } from '../db/schema.js';

export const createCheckoutSchema = z.strictObject({
  productId: z.uuid(),
  quantity: z.number().int().positive(),
  deliveryPincode: z.string().trim().min(1).max(20),
  deliveryCity: z.string().trim().min(1).max(100),
  deliveryState: z.string().trim().min(1).max(100),
  idempotencyKey: z.string().trim().min(1).max(255).optional(),
});

export type CreateCheckoutInput = z.infer<typeof createCheckoutSchema>;

export const abandonCheckoutSchema = z
  .strictObject({
    retryWindowMs: z.number().int().positive().max(86_400_000).optional(),
  })
  .optional();

export type AbandonCheckoutInput = z.infer<typeof abandonCheckoutSchema>;

export const checkoutIdParamSchema = z.uuid();

export interface CheckoutResponse {
  id: string;
  productId: string;
  locationId: string | null;
  quantity: number;
  deliveryPincode: string;
  deliveryCity: string;
  deliveryState: string;
  status: CheckoutStatus;
  idempotencyKey: string;
  abandonedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpireCheckoutsResponse {
  expiredCount: number;
  expiredCheckoutIds: string[];
}
