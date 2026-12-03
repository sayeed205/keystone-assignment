import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import {
  CheckoutExpiryScheduler,
  EXPIRY_SCHEDULER_ENABLED,
} from './checkout-expiry.scheduler.js';
import { CheckoutsController } from './checkouts.controller.js';
import { CheckoutsService } from './checkouts.service.js';
import { CLOCK, systemClock } from './clock.js';

@Module({
  imports: [InventoryModule, EventsModule],
  controllers: [CheckoutsController],
  providers: [
    CheckoutsService,
    CheckoutExpiryScheduler,
    {
      provide: CLOCK,
      useValue: systemClock,
    },
    {
      provide: EXPIRY_SCHEDULER_ENABLED,
      useValue: true,
    },
  ],
  exports: [CheckoutsService],
})
export class CheckoutsModule {}
