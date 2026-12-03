import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../clock.js';
import { EventsModule } from '../events/events.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CheckoutExpiryScheduler } from './checkout-expiry.scheduler.js';
import { CheckoutsController } from './checkouts.controller.js';
import { CheckoutsService } from './checkouts.service.js';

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
  ],
  exports: [CheckoutsService],
})
export class CheckoutsModule {}
