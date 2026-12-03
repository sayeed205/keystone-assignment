import {
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, desc, eq, isNotNull, lte } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { isForeignKeyViolation } from '../db/pg-errors.js';
import { type CheckoutRow, checkouts } from '../db/schema.js';
import { DomainEventsService } from '../events/domain-events.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import {
  assertCanMarkPaymentAbandoned,
  assertCanMarkPaymentFailed,
  assertCanMarkPaymentSuccess,
  evaluateReserveTransition,
} from './checkout-state.js';
import type {
  AbandonCheckoutInput,
  CheckoutResponse,
  CreateCheckoutInput,
  ExpireCheckoutsResponse,
} from './checkouts.schemas.js';
import { CLOCK, type Clock, systemClock } from './clock.js';
import { hashCheckoutPayload, resolveIdempotencyKey } from './idempotency.js';

const DEFAULT_RETRY_WINDOW_MS = 15 * 60 * 1000;

function toCheckoutResponse(row: CheckoutRow): CheckoutResponse {
  return {
    id: row.id,
    productId: row.productId,
    locationId: row.locationId,
    quantity: row.quantity,
    deliveryPincode: row.deliveryPincode,
    deliveryCity: row.deliveryCity,
    deliveryState: row.deliveryState,
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    abandonedAt: row.abandonedAt ? row.abandonedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class CheckoutsService {
  private readonly defaultRetryWindowMs: number;

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly inventory: InventoryService,
    @Optional() private readonly config?: ConfigService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
    @Optional() private readonly domainEvents?: DomainEventsService,
  ) {
    const rawWindow = this.config?.get<string>('ABANDONED_RETRY_WINDOW_MS');
    const parsed = rawWindow ? Number(rawWindow) : NaN;
    this.defaultRetryWindowMs =
      Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_RETRY_WINDOW_MS;
  }

  async startCheckout(
    input: CreateCheckoutInput,
    headerIdempotencyKey?: string,
  ): Promise<CheckoutResponse> {
    const idempotencyKey = resolveIdempotencyKey(headerIdempotencyKey, input.idempotencyKey);
    const payloadHash = hashCheckoutPayload(input);
    const now = this.clock.now();

    try {
      const [inserted] = await this.db
        .insert(checkouts)
        .values({
          productId: input.productId,
          quantity: input.quantity,
          deliveryPincode: input.deliveryPincode,
          deliveryCity: input.deliveryCity,
          deliveryState: input.deliveryState,
          status: 'INITIATED',
          idempotencyKey,
          payloadHash,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: checkouts.idempotencyKey })
        .returning();

      if (inserted) {
        this.domainEvents?.emit('checkout.changed');
        return toCheckoutResponse(inserted);
      }

      const [existing] = await this.db
        .select()
        .from(checkouts)
        .where(eq(checkouts.idempotencyKey, idempotencyKey));

      if (!existing) {
        throw new InternalServerErrorException('Idempotent checkout record disappeared');
      }

      if (existing.payloadHash !== payloadHash) {
        throw new ConflictException('Idempotency key already used with a different payload');
      }

      return toCheckoutResponse(existing);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new NotFoundException(`Product ${input.productId} not found`);
      }
      throw error;
    }
  }

  async reserve(checkoutId: string): Promise<CheckoutResponse> {
    const result = await this.db.transaction(async (tx) => {
      const [checkout] = await tx
        .select()
        .from(checkouts)
        .where(eq(checkouts.id, checkoutId))
        .for('update');

      if (!checkout) {
        throw new NotFoundException(`Checkout ${checkoutId} not found`);
      }

      const decision = evaluateReserveTransition(checkout.status);
      if (decision.action === 'RETURN_EXISTING') {
        return { response: toCheckoutResponse(checkout), changed: false };
      }

      const reserved = await this.inventory.reserveForCheckout(tx, {
        productId: checkout.productId,
        quantity: checkout.quantity,
        deliveryPincode: checkout.deliveryPincode,
        deliveryCity: checkout.deliveryCity,
        deliveryState: checkout.deliveryState,
      });

      const [updated] = await tx
        .update(checkouts)
        .set({
          locationId: reserved.locationId,
          status: 'RESERVED',
          updatedAt: this.clock.now(),
        })
        .where(eq(checkouts.id, checkoutId))
        .returning();

      return { response: toCheckoutResponse(updated), changed: true };
    });

    if (result.changed) {
      this.domainEvents?.emit('checkout.changed');
    }
    return result.response;
  }

  async markPaymentSuccess(checkoutId: string): Promise<CheckoutResponse> {
    const updated = await this.db.transaction(async (tx) => {
      const [checkout] = await tx
        .select()
        .from(checkouts)
        .where(eq(checkouts.id, checkoutId))
        .for('update');

      if (!checkout) {
        throw new NotFoundException(`Checkout ${checkoutId} not found`);
      }

      const now = this.clock.now();
      assertCanMarkPaymentSuccess(checkout.status, checkout.expiresAt, now);

      if (!checkout.locationId) {
        throw new InternalServerErrorException(
          `Checkout ${checkoutId} has no reserved location assigned`,
        );
      }

      await this.inventory.commitReservation(
        tx,
        checkout.productId,
        checkout.locationId,
        checkout.quantity,
      );

      const [saved] = await tx
        .update(checkouts)
        .set({
          status: 'SUCCEEDED',
          updatedAt: now,
        })
        .where(eq(checkouts.id, checkoutId))
        .returning();

      return toCheckoutResponse(saved);
    });

    this.domainEvents?.notifyCheckoutResolved(updated.id);
    this.domainEvents?.emit('checkout.changed');
    return updated;
  }

  async markPaymentFailed(checkoutId: string): Promise<CheckoutResponse> {
    const updated = await this.db.transaction(async (tx) => {
      const [checkout] = await tx
        .select()
        .from(checkouts)
        .where(eq(checkouts.id, checkoutId))
        .for('update');

      if (!checkout) {
        throw new NotFoundException(`Checkout ${checkoutId} not found`);
      }

      const now = this.clock.now();
      assertCanMarkPaymentFailed(checkout.status, checkout.expiresAt, now);

      if (!checkout.locationId) {
        throw new InternalServerErrorException(
          `Checkout ${checkoutId} has no reserved location assigned`,
        );
      }

      await this.inventory.releaseReservation(
        tx,
        checkout.productId,
        checkout.locationId,
        checkout.quantity,
      );

      const [saved] = await tx
        .update(checkouts)
        .set({
          status: 'FAILED',
          updatedAt: now,
        })
        .where(eq(checkouts.id, checkoutId))
        .returning();

      return toCheckoutResponse(saved);
    });

    this.domainEvents?.notifyCheckoutResolved(updated.id);
    this.domainEvents?.emit('checkout.changed');
    return updated;
  }

  async markPaymentAbandoned(
    checkoutId: string,
    input?: AbandonCheckoutInput,
  ): Promise<CheckoutResponse> {
    const result = await this.db.transaction(async (tx) => {
      const [checkout] = await tx
        .select()
        .from(checkouts)
        .where(eq(checkouts.id, checkoutId))
        .for('update');

      if (!checkout) {
        throw new NotFoundException(`Checkout ${checkoutId} not found`);
      }

      assertCanMarkPaymentAbandoned(checkout.status);

      const now = this.clock.now();
      const windowMs = input?.retryWindowMs ?? this.defaultRetryWindowMs;
      const expiresAt = new Date(now.getTime() + windowMs);

      const [saved] = await tx
        .update(checkouts)
        .set({
          status: 'ABANDONED',
          abandonedAt: now,
          expiresAt,
          updatedAt: now,
        })
        .where(eq(checkouts.id, checkoutId))
        .returning();

      return { response: toCheckoutResponse(saved), expiresAt };
    });

    this.domainEvents?.notifyCheckoutAbandoned(result.response.id, result.expiresAt);
    this.domainEvents?.emit('checkout.changed');
    return result.response;
  }

  async expireAbandonedCheckouts(): Promise<ExpireCheckoutsResponse> {
    const result = await this.db.transaction(async (tx) => {
      const now = this.clock.now();

      const expiredRows = await tx
        .update(checkouts)
        .set({
          status: 'EXPIRED',
          updatedAt: now,
        })
        .where(and(eq(checkouts.status, 'ABANDONED'), lte(checkouts.expiresAt, now)))
        .returning();

      const sortedRows = expiredRows.slice().sort((a, b) => {
        const locCompare = (a.locationId ?? '').localeCompare(b.locationId ?? '');
        if (locCompare !== 0) return locCompare;
        return a.productId.localeCompare(b.productId);
      });

      for (const row of sortedRows) {
        if (!row.locationId) {
          throw new InternalServerErrorException(
            `Expired checkout ${row.id} had no reserved location`,
          );
        }
        await this.inventory.releaseReservation(tx, row.productId, row.locationId, row.quantity);
      }

      return {
        expiredCount: expiredRows.length,
        expiredCheckoutIds: expiredRows.map((row) => row.id),
      };
    });

    if (result.expiredCount > 0) {
      for (const id of result.expiredCheckoutIds) {
        this.domainEvents?.notifyCheckoutResolved(id);
      }
      this.domainEvents?.emit('checkout.changed');
    }

    return result;
  }

  async findPendingAbandoned(): Promise<Array<{ id: string; expiresAt: Date }>> {
    const rows = await this.db
      .select({
        id: checkouts.id,
        expiresAt: checkouts.expiresAt,
      })
      .from(checkouts)
      .where(and(eq(checkouts.status, 'ABANDONED'), isNotNull(checkouts.expiresAt)));

    return rows.filter((row): row is { id: string; expiresAt: Date } => row.expiresAt !== null);
  }

  async findAll(): Promise<CheckoutResponse[]> {
    const rows = await this.db.select().from(checkouts).orderBy(desc(checkouts.createdAt));
    return rows.map(toCheckoutResponse);
  }

  async findOne(checkoutId: string): Promise<CheckoutResponse> {
    const [row] = await this.db.select().from(checkouts).where(eq(checkouts.id, checkoutId));
    if (!row) {
      throw new NotFoundException(`Checkout ${checkoutId} not found`);
    }
    return toCheckoutResponse(row);
  }
}
