import { Module } from '@nestjs/common';
import { DomainEventsService } from './domain-events.service.js';
import { EventsController } from './events.controller.js';

@Module({
  controllers: [EventsController],
  providers: [DomainEventsService],
  exports: [DomainEventsService],
})
export class EventsModule {}
