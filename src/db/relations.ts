import { defineRelations } from 'drizzle-orm';
import * as schema from './schema.js';

export const relations = defineRelations(schema, (r) => ({
  products: {
    inventory: r.many.inventory(),
    checkouts: r.many.checkouts(),
  },
  locations: {
    serviceZones: r.many.locationServiceZones(),
    inventory: r.many.inventory(),
    checkouts: r.many.checkouts(),
  },
  locationServiceZones: {
    location: r.one.locations({
      from: r.locationServiceZones.locationId,
      to: r.locations.id,
    }),
  },
  inventory: {
    product: r.one.products({
      from: r.inventory.productId,
      to: r.products.id,
    }),
    location: r.one.locations({
      from: r.inventory.locationId,
      to: r.locations.id,
    }),
  },
  checkouts: {
    product: r.one.products({
      from: r.checkouts.productId,
      to: r.products.id,
    }),
    location: r.one.locations({
      from: r.checkouts.locationId,
      to: r.locations.id,
    }),
  },
}));
