import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const checkoutStatusEnum = pgEnum('checkout_status', [
  'INITIATED',
  'RESERVED',
  'SUCCEEDED',
  'FAILED',
  'ABANDONED',
  'EXPIRED',
]);

export type CheckoutStatus = (typeof checkoutStatusEnum.enumValues)[number];

export const products = pgTable('products', {
  id: uuid('id').defaultRandom().primaryKey(),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const locations = pgTable(
  'locations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    state: text('state').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('locations_active_geo_idx').on(t.isActive, t.state, t.city)],
);

export const locationServiceZones = pgTable(
  'location_service_zones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    pincode: text('pincode').notNull(),
    priority: integer('priority').notNull(),
  },
  (t) => [
    uniqueIndex('service_zones_location_pincode_uidx').on(t.locationId, t.pincode),
    index('service_zones_pincode_priority_idx').on(t.pincode, t.priority),
    check('service_zones_priority_non_negative', sql`${t.priority} >= 0`),
  ],
);

export const inventory = pgTable(
  'inventory',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    stock: integer('stock').notNull().default(0),
    reserved: integer('reserved').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('inventory_product_location_uidx').on(t.productId, t.locationId),
    index('inventory_product_idx').on(t.productId),
    check('inventory_stock_non_negative', sql`${t.stock} >= 0`),
    check('inventory_reserved_non_negative', sql`${t.reserved} >= 0`),
    check('inventory_reserved_lte_stock', sql`${t.reserved} <= ${t.stock}`),
  ],
);

export const checkouts = pgTable(
  'checkouts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    deliveryPincode: text('delivery_pincode').notNull(),
    deliveryCity: text('delivery_city').notNull(),
    deliveryState: text('delivery_state').notNull(),
    status: checkoutStatusEnum('status').notNull().default('INITIATED'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    payloadHash: text('payload_hash').notNull(),
    abandonedAt: timestamp('abandoned_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('checkouts_status_expires_idx').on(t.status, t.expiresAt),
    index('checkouts_product_idx').on(t.productId),
    check('checkouts_quantity_positive', sql`${t.quantity} > 0`),
  ],
);

export type ProductRow = typeof products.$inferSelect;
export type LocationRow = typeof locations.$inferSelect;
export type ServiceZoneRow = typeof locationServiceZones.$inferSelect;
export type InventoryRow = typeof inventory.$inferSelect;
export type CheckoutRow = typeof checkouts.$inferSelect;
