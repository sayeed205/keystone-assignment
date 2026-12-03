CREATE TYPE "checkout_status" AS ENUM('INITIATED', 'RESERVED', 'SUCCEEDED', 'FAILED', 'ABANDONED', 'EXPIRED');--> statement-breakpoint
CREATE TABLE "checkouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"product_id" uuid NOT NULL,
	"location_id" uuid,
	"quantity" integer NOT NULL,
	"delivery_pincode" text NOT NULL,
	"delivery_city" text NOT NULL,
	"delivery_state" text NOT NULL,
	"status" "checkout_status" DEFAULT 'INITIATED'::"checkout_status" NOT NULL,
	"idempotency_key" text NOT NULL UNIQUE,
	"payload_hash" text NOT NULL,
	"abandoned_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkouts_quantity_positive" CHECK ("quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "inventory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"product_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_stock_non_negative" CHECK ("stock" >= 0),
	CONSTRAINT "inventory_reserved_non_negative" CHECK ("reserved" >= 0),
	CONSTRAINT "inventory_reserved_lte_stock" CHECK ("reserved" <= "stock")
);
--> statement-breakpoint
CREATE TABLE "location_service_zones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"location_id" uuid NOT NULL,
	"pincode" text NOT NULL,
	"priority" integer NOT NULL,
	CONSTRAINT "service_zones_priority_non_negative" CHECK ("priority" >= 0)
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" text NOT NULL,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"sku" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "checkouts_status_expires_idx" ON "checkouts" ("status","expires_at");--> statement-breakpoint
CREATE INDEX "checkouts_product_idx" ON "checkouts" ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_product_location_uidx" ON "inventory" ("product_id","location_id");--> statement-breakpoint
CREATE INDEX "inventory_product_idx" ON "inventory" ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "service_zones_location_pincode_uidx" ON "location_service_zones" ("location_id","pincode");--> statement-breakpoint
CREATE INDEX "service_zones_pincode_priority_idx" ON "location_service_zones" ("pincode","priority");--> statement-breakpoint
CREATE INDEX "locations_active_geo_idx" ON "locations" ("is_active","state","city");--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_location_id_locations_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_location_id_locations_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "location_service_zones" ADD CONSTRAINT "location_service_zones_location_id_locations_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE CASCADE;