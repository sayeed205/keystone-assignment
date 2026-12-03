import { z } from 'zod';

export const createProductSchema = z.strictObject({
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(200),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;

export const productIdParamSchema = z.uuid();

export interface ProductResponse {
  id: string;
  sku: string;
  name: string;
  createdAt: string;
}
