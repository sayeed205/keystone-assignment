import type { ExpireCheckoutsResponse } from '@keystone/contracts';
import { Inject, Injectable, Logger, type OnModuleDestroy, Optional } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CLOCK, type Clock, systemClock } from '../clock.js';

export interface ExpiryRunner {
  expireDue(): Promise<ExpireCheckoutsResponse>;
  listPending(): Promise<Array<{ id: string; expiresAt: Date }>>;
}

const TIMEOUT_PREFIX = 'checkout-expiry:';
const MAX_TIMEOUT_MS = 2_147_483_647;

@Injectable()
export class CheckoutExpiryScheduler implements OnModuleDestroy {
  private readonly logger = new Logger(CheckoutExpiryScheduler.name);
  private runner?: ExpiryRunner;

  constructor(
    private readonly schedulerRegistry: SchedulerRegistry,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
  ) {}

  async initialize(runner: ExpiryRunner): Promise<void> {
    this.runner = runner;

    try {
      const recovered = await runner.expireDue();
      if (recovered.expiredCount > 0) {
        this.logger.log(
          `Startup recovery expired ${recovered.expiredCount} overdue abandoned checkout(s)`,
        );
      }

      const pending = await runner.listPending();
      for (const row of pending) {
        this.scheduleExpiry(row.id, row.expiresAt);
      }
      if (pending.length > 0) {
        this.logger.log(`Armed exact expiry timers for ${pending.length} abandoned checkout(s)`);
      }
    } catch (error) {
      const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
      this.logger.error('Failed startup abandoned-checkout recovery', message);
    }
  }

  scheduleExpiry(checkoutId: string, expiresAt: Date): void {
    const name = `${TIMEOUT_PREFIX}${checkoutId}`;
    this.cancelExpiry(checkoutId);

    const remainingMs = Math.max(0, expiresAt.getTime() - this.clock.now().getTime());
    const delayMs = Math.min(remainingMs, MAX_TIMEOUT_MS);

    const handle = setTimeout(() => {
      if (this.schedulerRegistry.doesExist('timeout', name)) {
        this.schedulerRegistry.deleteTimeout(name);
      }
      if (remainingMs > MAX_TIMEOUT_MS) {
        this.scheduleExpiry(checkoutId, expiresAt);
        return;
      }
      void this.handleExpiryTimeout(checkoutId);
    }, delayMs);

    handle.unref?.();
    this.schedulerRegistry.addTimeout(name, handle);
  }

  cancelExpiry(checkoutId: string): void {
    const name = `${TIMEOUT_PREFIX}${checkoutId}`;
    if (this.schedulerRegistry.doesExist('timeout', name)) {
      this.schedulerRegistry.deleteTimeout(name);
    }
  }

  onModuleDestroy(): void {
    for (const name of this.schedulerRegistry.getTimeouts()) {
      if (name.startsWith(TIMEOUT_PREFIX)) {
        this.schedulerRegistry.deleteTimeout(name);
      }
    }
  }

  private async handleExpiryTimeout(checkoutId: string): Promise<void> {
    if (!this.runner) {
      return;
    }
    try {
      const result = await this.runner.expireDue();
      if (result.expiredCount > 0) {
        this.logger.log(
          `Expired ${result.expiredCount} abandoned checkout(s): ${result.expiredCheckoutIds.join(', ')}`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
      this.logger.error(`Failed expiring abandoned checkout ${checkoutId}`, message);
    }
  }
}
