import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { type Subscription } from 'rxjs';
import { DomainEventsService } from '../events/domain-events.service.js';
import { CheckoutsService } from './checkouts.service.js';
import { CLOCK, type Clock, systemClock } from './clock.js';

export const EXPIRY_SCHEDULER_ENABLED = Symbol('EXPIRY_SCHEDULER_ENABLED');
const TIMEOUT_PREFIX = 'checkout-expiry:';
const MAX_TIMEOUT_MS = 2_147_483_647;

@Injectable()
export class CheckoutExpiryScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(CheckoutExpiryScheduler.name);
  private readonly subscriptions: Subscription[] = [];

  constructor(
    private readonly checkouts: CheckoutsService,
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly domainEvents: DomainEventsService,
    @Optional() @Inject(CLOCK) private readonly clock: Clock = systemClock,
    @Optional() @Inject(EXPIRY_SCHEDULER_ENABLED) private readonly enabled: boolean = true,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.enabled) {
      return;
    }

    this.subscriptions.push(
      this.domainEvents.abandoned$.subscribe(({ checkoutId, expiresAt }) => {
        this.scheduleExpiry(checkoutId, expiresAt);
      }),
      this.domainEvents.resolved$.subscribe((checkoutId) => {
        this.cancelExpiry(checkoutId);
      }),
    );

    try {
      const recovered = await this.checkouts.expireAbandonedCheckouts();
      if (recovered.expiredCount > 0) {
        this.logger.log(
          `Startup recovery expired ${recovered.expiredCount} overdue abandoned checkout(s)`,
        );
      }

      const pending = await this.checkouts.findPendingAbandoned();
      for (const row of pending) {
        this.scheduleExpiry(row.id, row.expiresAt);
      }
      if (pending.length > 0) {
        this.logger.log(`Armed exact expiry timers for ${pending.length} abandoned checkout(s)`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.stack ?? error.message : String(error);
      this.logger.error('Failed startup abandoned-checkout recovery', message);
    }
  }

  scheduleExpiry(checkoutId: string, expiresAt: Date): void {
    if (!this.enabled) {
      return;
    }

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
    for (const sub of this.subscriptions) {
      sub.unsubscribe();
    }
    this.subscriptions.length = 0;

    for (const name of this.schedulerRegistry.getTimeouts()) {
      if (name.startsWith(TIMEOUT_PREFIX)) {
        this.schedulerRegistry.deleteTimeout(name);
      }
    }
  }

  private async handleExpiryTimeout(checkoutId: string): Promise<void> {
    try {
      const result = await this.checkouts.expireAbandonedCheckouts();
      if (result.expiredCount > 0) {
        this.logger.log(
          `Expired ${result.expiredCount} abandoned checkout(s): ${result.expiredCheckoutIds.join(', ')}`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.stack ?? error.message : String(error);
      this.logger.error(`Failed expiring abandoned checkout ${checkoutId}`, message);
    }
  }
}
