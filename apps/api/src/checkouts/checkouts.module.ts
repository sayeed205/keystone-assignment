import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CheckoutExpiryScheduler } from './checkout-expiry.scheduler.js';
import { CheckoutsController } from './checkouts.controller.js';
import { CheckoutsService } from './checkouts.service.js';
import { CLOCK, systemClock } from './clock.js';

@Module({
  imports: [InventoryModule],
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
