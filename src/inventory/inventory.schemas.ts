import { z } from 'zod';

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

export const uuidParamSchema = z.uuid();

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
