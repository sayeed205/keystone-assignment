import { z } from 'zod';

// Shared UUID param schema
export const uuidParamSchema = z.uuid();

// Products
export const createProductSchema = z.strictObject({
  sku: z.string().trim().min(1, 'SKU is required').max(64),
  name: z.string().trim().min(1, 'Product name is required').max(200),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export interface ProductResponse {
  id: string;
  sku: string;
  name: string;
  createdAt: string;
}

// Locations & Service Zones
export const serviceZoneInputSchema = z.strictObject({
  pincode: z.string().trim().min(1, 'Pincode is required').max(20),
  priority: z.number().int().min(0),
});
export type ServiceZoneInput = z.infer<typeof serviceZoneInputSchema>;

export const createLocationSchema = z
  .strictObject({
    name: z.string().trim().min(1, 'Location name is required').max(200),
    city: z.string().trim().min(1, 'City is required').max(100),
    state: z.string().trim().min(1, 'State is required').max(100),
    isActive: z.boolean().optional().default(true),
    serviceZones: z.array(serviceZoneInputSchema).optional().default([]),
  })
  .refine(
    (data) => {
      const seen = new Set<string>();
      for (const zone of data.serviceZones) {
        if (seen.has(zone.pincode)) return false;
        seen.add(zone.pincode);
      }
      return true;
    },
    {
      message: 'serviceZones must not contain duplicate pincodes for the same location',
      path: ['serviceZones'],
    },
  );
export type CreateLocationInput = z.infer<typeof createLocationSchema>;

export const updateLocationStatusSchema = z.strictObject({
  isActive: z.boolean(),
});
export type UpdateLocationStatusInput = z.infer<typeof updateLocationStatusSchema>;

export interface ServiceZoneResponse {
  pincode: string;
  priority: number;
}

export interface LocationResponse {
  id: string;
  name: string;
  city: string;
  state: string;
  isActive: boolean;
  serviceZones: ServiceZoneResponse[];
  createdAt: string;
}

// Inventory
export const addInventorySchema = z.strictObject({
  productId: z.uuid(),
  locationId: z.uuid(),
  quantity: z.number().int().positive(),
});
export type AddInventoryInput = z.infer<typeof addInventorySchema>;

export const inventoryQuerySchema = z.strictObject({
  productId: z.uuid().optional(),
  locationId: z.uuid().optional(),
});
export type InventoryQueryInput = z.infer<typeof inventoryQuerySchema>;

export interface InventoryItemResponse {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  locationId: string;
  locationName: string;
  city: string;
  state: string;
  isActive: boolean;
  stock: number;
  reserved: number;
  available: number;
  updatedAt: string;
}

export interface ProductAvailabilityLocationBreakdown {
  locationId: string;
  locationName: string;
  city: string;
  state: string;
  isActive: boolean;
  stock: number;
  reserved: number;
  available: number;
  serviceZones: ServiceZoneResponse[];
}

export interface ProductAvailabilityResponse {
  productId: string;
  sku: string;
  name: string;
  totalStock: number;
  totalReserved: number;
  available: number;
  locations: ProductAvailabilityLocationBreakdown[];
}

// Checkouts
export const checkoutStatusValues = [
  'INITIATED',
  'RESERVED',
  'SUCCEEDED',
  'FAILED',
  'ABANDONED',
  'EXPIRED',
] as const;
export type CheckoutStatus = (typeof checkoutStatusValues)[number];

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(1, 'Idempotency key is required')
  .max(255, 'Idempotency key must be at most 255 characters');

export const createCheckoutSchema = z.strictObject({
  productId: z.uuid(),
  quantity: z.number().int().positive(),
  deliveryPincode: z.string().trim().min(1, 'Delivery pincode is required').max(20),
  deliveryCity: z.string().trim().min(1, 'Delivery city is required').max(100),
  deliveryState: z.string().trim().min(1, 'Delivery state is required').max(100),
  idempotencyKey: idempotencyKeySchema.optional(),
});
export type CreateCheckoutInput = z.infer<typeof createCheckoutSchema>;

export const abandonCheckoutSchema = z
  .strictObject({
    retryWindowMs: z.number().int().positive().max(86_400_000).optional(),
  })
  .optional();
export type AbandonCheckoutInput = z.infer<typeof abandonCheckoutSchema>;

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

export interface HealthResponse {
  status: 'ok' | 'error';
  database: 'up' | 'down';
}

// Realtime Domain Events (SSE)
export const domainEventTypes = ['catalog.changed', 'inventory.changed', 'checkout.changed'] as const;
export type DomainEventType = (typeof domainEventTypes)[number];

export interface DomainEvent {
  type: DomainEventType;
  timestamp: string;
}

export const SSE_CONNECTED_EVENT = 'connected' as const;
