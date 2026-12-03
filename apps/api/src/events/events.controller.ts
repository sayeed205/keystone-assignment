import { Controller, type MessageEvent, Sse, SseSignal } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { DomainEventsService } from './domain-events.service.js';

@Controller('events')
export class EventsController {
  constructor(private readonly domainEvents: DomainEventsService) {}

  @Sse()
  stream(@SseSignal() signal: AbortSignal): Observable<MessageEvent> {
    return this.domainEvents.stream(signal);
  }
}
