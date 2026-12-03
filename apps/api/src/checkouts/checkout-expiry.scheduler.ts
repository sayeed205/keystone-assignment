import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CheckoutsService } from './checkouts.service.js';

export const EXPIRY_SWEEP_INTERVAL_NAME = 'checkout-expiry-sweep';
const DEFAULT_SWEEP_INTERVAL_MS = 5_000;

@Injectable()
export class CheckoutExpiryScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(CheckoutExpiryScheduler.name);
  private readonly intervalMs: number;
  private isSweeping = false;

  constructor(
    private readonly checkouts: CheckoutsService,
    private readonly schedulerRegistry: SchedulerRegistry,
    @Optional() private readonly config?: ConfigService,
  ) {
    const raw = this.config?.get<number | string>('EXPIRY_SWEEP_INTERVAL_MS');
    const parsed = raw !== undefined ? Number(raw) : NaN;
    this.intervalMs =
      Number.isInteger(parsed) && parsed >= 0 ? parsed : DEFAULT_SWEEP_INTERVAL_MS;
  }

  onApplicationBootstrap(): void {
    if (this.intervalMs === 0) {
      this.logger.log('Background checkout expiry sweep disabled (EXPIRY_SWEEP_INTERVAL_MS=0)');
      return;
    }

    const interval = setInterval(() => {
      void this.runSweep();
    }, this.intervalMs);
    interval.unref?.();

    this.schedulerRegistry.addInterval(EXPIRY_SWEEP_INTERVAL_NAME, interval);
    this.logger.log(`Scheduled checkout expiry sweep every ${this.intervalMs}ms`);
  }

  onModuleDestroy(): void {
    if (this.schedulerRegistry.doesExist('interval', EXPIRY_SWEEP_INTERVAL_NAME)) {
      this.schedulerRegistry.deleteInterval(EXPIRY_SWEEP_INTERVAL_NAME);
    }
  }

  async runSweep(): Promise<void> {
    if (this.isSweeping) {
      return;
    }

    this.isSweeping = true;
    try {
      const result = await this.checkouts.expireAbandonedCheckouts();
      if (result.expiredCount > 0) {
        this.logger.log(
          `Expired ${result.expiredCount} abandoned checkout(s): ${result.expiredCheckoutIds.join(', ')}`,
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.stack ?? error.message : String(error);
      this.logger.error('Failed to expire abandoned checkouts during background sweep', message);
    } finally {
      this.isSweeping = false;
    }
  }
}
