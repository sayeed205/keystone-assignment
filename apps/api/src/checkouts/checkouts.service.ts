import {
  type AbandonCheckoutInput,
  type CheckoutResponse,
  type CheckoutStatus,
  type CreateCheckoutInput,
  type ExpireCheckoutsResponse,
  idempotencyKeySchema,
} from '@keystone/contracts';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  type OnApplicationBootstrap,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, desc, eq, inArray, isNotNull, lte } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { CLOCK, type Clock, systemClock } from '../clock.js';
import type { AppEnv } from '../config/env.js';
import type { Database } from '../db/database.js';
import { isForeignKeyViolation } from '../db/pg-errors.js';
import { type CheckoutRow, checkouts } from '../db/schema.js';
import { DomainEventsService } from '../events/domain-events.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { CheckoutExpiryScheduler } from './checkout-expiry.scheduler.js';

const DEFAULT_RETRY_WINDOW_MS = 15 * 60 * 1000;

function resolveIdempotencyKey(headerKey?: string, bodyKey?: string): string {
  const normalizedHeader = headerKey?.trim();
  const normalizedBody = bodyKey?.trim();

  if (normalizedHeader && normalizedBody && normalizedHeader !== normalizedBody) {
    throw new BadRequestException(
      'Idempotency-Key header and body idempotencyKey must match when both are provided',
    );
  }

  const candidate = normalizedHeader || normalizedBody;
  if (!candidate) {
    throw new BadRequestException(
      'An idempotency key is required via Idempotency-Key header or idempotencyKey body field',
    );
  }

  const parsed = idempotencyKeySchema.safeParse(candidate);
  if (!parsed.success) {
    throw new BadRequestException(parsed.error.issues.map((issue) => issue.message).join('; '));
  }

  return parsed.data;
}

function hashCheckoutPayload(input: CreateCheckoutInput): string {
  const canonical = JSON.stringify({
    productId: input.productId,
    quantity: input.quantity,
    deliveryPincode: input.deliveryPincode,
    deliveryCity: input.deliveryCity,
    deliveryState: input.deliveryState,
  });

  return createHash('sha256').update(canonical).digest('hex');
}

function evaluateReserveTransition(status: CheckoutStatus): 'RESERVE' | 'RETURN_EXISTING' {
  if (status === 'INITIATED') {
    return 'RESERVE';
  }
  if (status === 'RESERVED') {
    return 'RETURN_EXISTING';
  }
  throw new ConflictException(`Cannot reserve checkout in status ${status}`);
}

function assertCanResolvePayment(
  status: CheckoutStatus,
  expiresAt: Date | null,
  now: Date,
  outcome: 'succeeded' | 'failed',
): void {
  if (outcome === 'succeeded' && status === 'INITIATED') {
    throw new ConflictException('Checkout must reserve stock before payment can succeed');
  }
  if (status === 'RESERVED') {
    return;
  }
  if (status === 'ABANDONED') {
    if (!expiresAt || expiresAt.getTime() <= now.getTime()) {
      throw new ConflictException('Abandoned checkout retry window has expired');
    }
    return;
  }
  throw new ConflictException(`Cannot mark payment ${outcome} for checkout in status ${status}`);
}

function assertCanMarkPaymentAbandoned(status: CheckoutStatus): void {
  if (status !== 'RESERVED') {
    throw new ConflictException(
      `Cannot mark payment user-dropped/abandoned for checkout in status ${status}`,
    );
  }
}

function assertCanExpireAbandoned(
  status: CheckoutStatus,
  expiresAt: Date | null,
  now: Date,
): void {
  if (status !== 'ABANDONED' || !expiresAt || expiresAt.getTime() > now.getTime()) {
    throw new ConflictException(`Cannot expire checkout in status ${status}`);
  }
}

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
export class CheckoutsService implements OnApplicationBootstrap {
  private readonly defaultRetryWindowMs: number;

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly inventory: InventoryService,
    @Optional() private readonly config?: ConfigService<AppEnv>,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
    @Optional() private readonly domainEvents?: DomainEventsService,
    @Optional() private readonly expiryScheduler?: CheckoutExpiryScheduler,
  ) {
    this.defaultRetryWindowMs =
      this.config?.get('ABANDONED_RETRY_WINDOW_MS', { infer: true }) ?? DEFAULT_RETRY_WINDOW_MS;
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.expiryScheduler?.initialize({
      expireDue: () => this.expireAbandonedCheckouts(),
      listPending: () => this.findPendingAbandoned(),
    });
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

      return this.resolveExistingIdempotentCheckout(idempotencyKey, payloadHash);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        const [existing] = await this.db
          .select()
          .from(checkouts)
          .where(eq(checkouts.idempotencyKey, idempotencyKey));
        if (existing) {
          throw new ConflictException('Idempotency key already used with a different payload');
        }
        throw new NotFoundException(`Product ${input.productId} not found`);
      }
      throw error;
    }
  }

  private async resolveExistingIdempotentCheckout(
    idempotencyKey: string,
    payloadHash: string,
  ): Promise<CheckoutResponse> {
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

      if (evaluateReserveTransition(checkout.status) === 'RETURN_EXISTING') {
        return { response: toCheckoutResponse(checkout), changed: false };
      }

      const now = this.clock.now();
      const reserved = await this.inventory.reserveForCheckout(
        tx,
        {
          productId: checkout.productId,
          quantity: checkout.quantity,
          deliveryPincode: checkout.deliveryPincode,
          deliveryCity: checkout.deliveryCity,
          deliveryState: checkout.deliveryState,
        },
        now,
      );

      const [updated] = await tx
        .update(checkouts)
        .set({
          locationId: reserved.locationId,
          status: 'RESERVED',
          updatedAt: now,
        })
        .where(eq(checkouts.id, checkoutId))
        .returning();

      return { response: toCheckoutResponse(updated), changed: true };
    });

    if (result.changed) {
      this.domainEvents?.emit('checkout.changed');
      this.domainEvents?.emit('inventory.changed');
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
      assertCanResolvePayment(checkout.status, checkout.expiresAt, now, 'succeeded');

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
        now,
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

    this.expiryScheduler?.cancelExpiry(updated.id);
    this.domainEvents?.emit('checkout.changed');
    this.domainEvents?.emit('inventory.changed');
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
      assertCanResolvePayment(checkout.status, checkout.expiresAt, now, 'failed');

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
        now,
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

    this.expiryScheduler?.cancelExpiry(updated.id);
    this.domainEvents?.emit('checkout.changed');
    this.domainEvents?.emit('inventory.changed');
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

    this.expiryScheduler?.scheduleExpiry(result.response.id, result.expiresAt);
    this.domainEvents?.emit('checkout.changed');
    return result.response;
  }

  async expireAbandonedCheckouts(): Promise<ExpireCheckoutsResponse> {
    const result = await this.db.transaction(async (tx) => {
      const now = this.clock.now();

      const dueRows = await tx
        .select()
        .from(checkouts)
        .where(and(eq(checkouts.status, 'ABANDONED'), lte(checkouts.expiresAt, now)))
        .orderBy(asc(checkouts.locationId), asc(checkouts.productId), asc(checkouts.id))
        .for('update');

      if (dueRows.length === 0) {
        return { expiredCount: 0, expiredCheckoutIds: [] };
      }

      for (const row of dueRows) {
        assertCanExpireAbandoned(row.status, row.expiresAt, now);
        if (!row.locationId) {
          throw new InternalServerErrorException(
            `Expired checkout ${row.id} had no reserved location`,
          );
        }
        await this.inventory.releaseReservation(
          tx,
          row.productId,
          row.locationId,
          row.quantity,
          now,
        );
      }

      const expiredIds = dueRows.map((row) => row.id);
      await tx
        .update(checkouts)
        .set({
          status: 'EXPIRED',
          updatedAt: now,
        })
        .where(inArray(checkouts.id, expiredIds));

      return {
        expiredCount: expiredIds.length,
        expiredCheckoutIds: expiredIds,
      };
    });

    if (result.expiredCount > 0) {
      for (const id of result.expiredCheckoutIds) {
        this.expiryScheduler?.cancelExpiry(id);
      }
      this.domainEvents?.emit('checkout.changed');
      this.domainEvents?.emit('inventory.changed');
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
