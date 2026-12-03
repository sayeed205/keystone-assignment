import { ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { asc, eq } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { isUniqueViolation } from '../db/pg-errors.js';
import { type ProductRow, products } from '../db/schema.js';
import { DomainEventsService } from '../events/domain-events.service.js';
import type { CreateProductInput, ProductResponse } from './products.schemas.js';

function toProductResponse(row: ProductRow): ProductResponse {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class ProductsService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Optional() private readonly domainEvents?: DomainEventsService,
  ) {}

  async create(input: CreateProductInput): Promise<ProductResponse> {
    try {
      const [created] = await this.db
        .insert(products)
        .values({
          sku: input.sku,
          name: input.name,
        })
        .returning();

      this.domainEvents?.emit('catalog.changed');
      return toProductResponse(created);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(`Product with SKU "${input.sku}" already exists`);
      }
      throw error;
    }
  }

  async findAll(): Promise<ProductResponse[]> {
    const rows = await this.db.select().from(products).orderBy(asc(products.createdAt));
    return rows.map(toProductResponse);
  }

  async findOne(id: string): Promise<ProductResponse> {
    const [row] = await this.db.select().from(products).where(eq(products.id, id));
    if (!row) {
      throw new NotFoundException(`Product ${id} not found`);
    }
    return toProductResponse(row);
  }
}
