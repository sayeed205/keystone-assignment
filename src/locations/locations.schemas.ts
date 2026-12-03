import { z } from 'zod';

export const serviceZoneInputSchema = z.strictObject({
  pincode: z.string().trim().min(1).max(20),
  priority: z.number().int().min(0),
});

export const createLocationSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(200),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().min(1).max(100),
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

export const locationIdParamSchema = z.uuid();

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
