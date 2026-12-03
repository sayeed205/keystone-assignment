import type {
  AddInventoryInput,
  InventoryItemResponse,
  InventoryQueryInput,
  ProductAvailabilityResponse,
  ServiceZoneResponse,
} from '@keystone/contracts';
import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, exists, inArray, sql } from 'drizzle-orm';
import { CLOCK, type Clock, systemClock } from '../clock.js';
import type { Database, DbTransaction } from '../db/database.js';
import { isForeignKeyViolation } from '../db/pg-errors.js';
import { inventory, locationServiceZones, locations, products } from '../db/schema.js';
import { DomainEventsService } from '../events/domain-events.service.js';
import { type SelectionTier, rankCandidateLocations } from './location-selection.js';

export interface ReserveStockParams {
  productId: string;
  quantity: number;
  deliveryPincode: string;
  deliveryCity: string;
  deliveryState: string;
}

export interface ReservedStockResult {
  locationId: string;
  locationName: string;
  tier: SelectionTier;
  stock: number;
  reserved: number;
  available: number;
}

@Injectable()
export class InventoryService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Optional() private readonly domainEvents?: DomainEventsService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  async addStock(input: AddInventoryInput): Promise<InventoryItemResponse> {
    const now = this.clock.now();
    try {
      const [upserted] = await this.db
        .insert(inventory)
        .values({
          productId: input.productId,
          locationId: input.locationId,
          stock: input.quantity,
          reserved: 0,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [inventory.productId, inventory.locationId],
          set: {
            stock: sql`${inventory.stock} + ${input.quantity}`,
            updatedAt: now,
          },
        })
        .returning();

      const rows = await this.listInventory({
        productId: upserted.productId,
        locationId: upserted.locationId,
      });
      this.domainEvents?.emit('inventory.changed');
      return rows[0];
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new NotFoundException('Product or location does not exist');
      }
      throw error;
    }
  }

  async getProductAvailability(productId: string): Promise<ProductAvailabilityResponse> {
    const [product] = await this.db.select().from(products).where(eq(products.id, productId));
    if (!product) {
      throw new NotFoundException(`Product ${productId} not found`);
    }

    const rows = await this.db
      .select({
        locationId: locations.id,
        locationName: locations.name,
        city: locations.city,
        state: locations.state,
        isActive: locations.isActive,
        stock: inventory.stock,
        reserved: inventory.reserved,
      })
      .from(inventory)
      .innerJoin(locations, eq(inventory.locationId, locations.id))
      .where(eq(inventory.productId, productId))
      .orderBy(asc(locations.name), asc(locations.id));

    const zonesByLocation = new Map<string, ServiceZoneResponse[]>();
    if (rows.length > 0) {
      const zoneRows = await this.db
        .select({
          locationId: locationServiceZones.locationId,
          pincode: locationServiceZones.pincode,
          priority: locationServiceZones.priority,
        })
        .from(locationServiceZones)
        .where(
          inArray(
            locationServiceZones.locationId,
            rows.map((row) => row.locationId),
          ),
        )
        .orderBy(asc(locationServiceZones.priority), asc(locationServiceZones.pincode));

      for (const zone of zoneRows) {
        const list = zonesByLocation.get(zone.locationId);
        const entry = { pincode: zone.pincode, priority: zone.priority };
        if (list) {
          list.push(entry);
        } else {
          zonesByLocation.set(zone.locationId, [entry]);
        }
      }
    }

    let totalStock = 0;
    let totalReserved = 0;

    const locationBreakdown = rows.map((row) => {
      if (row.isActive) {
        totalStock += row.stock;
        totalReserved += row.reserved;
      }
      return {
        ...row,
        available: row.stock - row.reserved,
        serviceZones: zonesByLocation.get(row.locationId) ?? [],
      };
    });

    return {
      productId: product.id,
      sku: product.sku,
      name: product.name,
      totalStock,
      totalReserved,
      available: totalStock - totalReserved,
      locations: locationBreakdown,
    };
  }

  async listInventory(query: InventoryQueryInput): Promise<InventoryItemResponse[]> {
    const conditions = [];
    if (query.productId) {
      conditions.push(eq(inventory.productId, query.productId));
    }
    if (query.locationId) {
      conditions.push(eq(inventory.locationId, query.locationId));
    }

    const rows = await this.db
      .select({
        id: inventory.id,
        productId: inventory.productId,
        productSku: products.sku,
        productName: products.name,
        locationId: inventory.locationId,
        locationName: locations.name,
        city: locations.city,
        state: locations.state,
        isActive: locations.isActive,
        stock: inventory.stock,
        reserved: inventory.reserved,
        updatedAt: inventory.updatedAt,
      })
      .from(inventory)
      .innerJoin(products, eq(inventory.productId, products.id))
      .innerJoin(locations, eq(inventory.locationId, locations.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(locations.name), asc(products.sku));

    return rows.map((row) => ({
      ...row,
      available: row.stock - row.reserved,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async getLocationInventory(locationId: string): Promise<InventoryItemResponse[]> {
    const [location] = await this.db.select().from(locations).where(eq(locations.id, locationId));
    if (!location) {
      throw new NotFoundException(`Location ${locationId} not found`);
    }
    return this.listInventory({ locationId });
  }

  /**
   * Transactional seam: selects the highest-ranked eligible location and atomically
   * increments `reserved` only if `(stock - reserved) >= quantity` and the location remains active.
   * If a concurrent transaction claims or deactivates a candidate first, it falls through to the next candidate.
   */
  async reserveForCheckout(
    tx: DbTransaction,
    params: ReserveStockParams,
    now: Date = this.clock.now(),
  ): Promise<ReservedStockResult> {
    const rows = await tx
      .select({
        locationId: locations.id,
        locationName: locations.name,
        city: locations.city,
        state: locations.state,
        isActive: locations.isActive,
        stock: inventory.stock,
        reserved: inventory.reserved,
        serviceZonePriority: locationServiceZones.priority,
      })
      .from(inventory)
      .innerJoin(locations, eq(inventory.locationId, locations.id))
      .leftJoin(
        locationServiceZones,
        and(
          eq(locationServiceZones.locationId, locations.id),
          eq(locationServiceZones.pincode, params.deliveryPincode),
        ),
      )
      .where(
        and(
          eq(inventory.productId, params.productId),
          eq(locations.isActive, true),
          sql`${inventory.stock} - ${inventory.reserved} >= ${params.quantity}`,
        ),
      );

    const ranked = rankCandidateLocations(rows, {
      pincode: params.deliveryPincode,
      city: params.deliveryCity,
      state: params.deliveryState,
      quantity: params.quantity,
    });

    for (const candidate of ranked) {
      const [updated] = await tx
        .update(inventory)
        .set({
          reserved: sql`${inventory.reserved} + ${params.quantity}`,
          updatedAt: now,
        })
        .where(
          and(
            eq(inventory.productId, params.productId),
            eq(inventory.locationId, candidate.locationId),
            sql`${inventory.stock} - ${inventory.reserved} >= ${params.quantity}`,
            exists(
              tx
                .select({ id: locations.id })
                .from(locations)
                .where(and(eq(locations.id, inventory.locationId), eq(locations.isActive, true))),
            ),
          ),
        )
        .returning();

      if (updated) {
        return {
          locationId: candidate.locationId,
          locationName: candidate.locationName,
          tier: candidate.tier,
          stock: updated.stock,
          reserved: updated.reserved,
          available: updated.stock - updated.reserved,
        };
      }
    }

    throw new ConflictException(
      `No active location can fulfill quantity ${params.quantity} for product ${params.productId}`,
    );
  }

  /**
   * Converts reserved stock into sold stock (`stock -= qty`, `reserved -= qty`).
   */
  async commitReservation(
    tx: DbTransaction,
    productId: string,
    locationId: string,
    quantity: number,
    now: Date = this.clock.now(),
  ): Promise<void> {
    const [updated] = await tx
      .update(inventory)
      .set({
        stock: sql`${inventory.stock} - ${quantity}`,
        reserved: sql`${inventory.reserved} - ${quantity}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(inventory.productId, productId),
          eq(inventory.locationId, locationId),
          sql`${inventory.reserved} >= ${quantity}`,
          sql`${inventory.stock} >= ${quantity}`,
        ),
      )
      .returning();

    if (!updated) {
      throw new InternalServerErrorException(
        `Inventory invariant failure committing reservation for product ${productId} at location ${locationId}`,
      );
    }
  }

  /**
   * Releases reserved stock back into available pool (`reserved -= qty`).
   */
  async releaseReservation(
    tx: DbTransaction,
    productId: string,
    locationId: string,
    quantity: number,
    now: Date = this.clock.now(),
  ): Promise<void> {
    const [updated] = await tx
      .update(inventory)
      .set({
        reserved: sql`${inventory.reserved} - ${quantity}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(inventory.productId, productId),
          eq(inventory.locationId, locationId),
          sql`${inventory.reserved} >= ${quantity}`,
        ),
      )
      .returning();

    if (!updated) {
      throw new InternalServerErrorException(
        `Inventory invariant failure releasing reservation for product ${productId} at location ${locationId}`,
      );
    }
  }
}
