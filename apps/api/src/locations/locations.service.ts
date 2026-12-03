import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, eq } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import {
  type LocationRow,
  type ServiceZoneRow,
  locationServiceZones,
  locations,
} from '../db/schema.js';
import { DomainEventsService } from '../events/domain-events.service.js';
import type { CreateLocationInput, LocationResponse } from './locations.schemas.js';

function toLocationResponse(row: LocationRow, zones: ServiceZoneRow[]): LocationResponse {
  return {
    id: row.id,
    name: row.name,
    city: row.city,
    state: row.state,
    isActive: row.isActive,
    serviceZones: zones
      .slice()
      .sort((a, b) => a.priority - b.priority || a.pincode.localeCompare(b.pincode))
      .map((z) => ({ pincode: z.pincode, priority: z.priority })),
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class LocationsService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Optional() private readonly domainEvents?: DomainEventsService,
  ) {}

  async create(input: CreateLocationInput): Promise<LocationResponse> {
    const created = await this.db.transaction(async (tx) => {
      const [location] = await tx
        .insert(locations)
        .values({
          name: input.name,
          city: input.city,
          state: input.state,
          isActive: input.isActive,
        })
        .returning();

      let zones: ServiceZoneRow[] = [];
      if (input.serviceZones.length > 0) {
        zones = await tx
          .insert(locationServiceZones)
          .values(
            input.serviceZones.map((zone) => ({
              locationId: location.id,
              pincode: zone.pincode,
              priority: zone.priority,
            })),
          )
          .returning();
      }

      return toLocationResponse(location, zones);
    });

    this.domainEvents?.emit('catalog.changed');
    return created;
  }

  async findAll(): Promise<LocationResponse[]> {
    const rows = await this.db.query.locations.findMany({
      with: { serviceZones: true },
      orderBy: { createdAt: 'asc' },
    });

    return rows.map((row) => toLocationResponse(row, row.serviceZones));
  }

  async findOne(id: string): Promise<LocationResponse> {
    const row = await this.db.query.locations.findFirst({
      where: { id },
      with: { serviceZones: true },
    });
    if (!row) {
      throw new NotFoundException(`Location ${id} not found`);
    }
    return toLocationResponse(row, row.serviceZones);
  }

  async setActive(id: string, isActive: boolean): Promise<LocationResponse> {
    const [updated] = await this.db
      .update(locations)
      .set({ isActive })
      .where(eq(locations.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundException(`Location ${id} not found`);
    }

    const zones = await this.db
      .select()
      .from(locationServiceZones)
      .where(eq(locationServiceZones.locationId, id))
      .orderBy(asc(locationServiceZones.priority));

    this.domainEvents?.emit('catalog.changed');
    return toLocationResponse(updated, zones);
  }
}
