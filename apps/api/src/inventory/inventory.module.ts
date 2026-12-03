import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../clock.js';
import { EventsModule } from '../events/events.module.js';
import { InventoryController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';

@Module({
  imports: [EventsModule],
  controllers: [InventoryController],
  providers: [
    InventoryService,
    {
      provide: CLOCK,
      useValue: systemClock,
    },
  ],
  exports: [InventoryService],
})
export class InventoryModule {}
