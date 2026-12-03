import { type DomainEvent, type DomainEventType, SSE_CONNECTED_EVENT } from '@keystone/contracts';
import { Injectable, type MessageEvent, type OnModuleDestroy } from '@nestjs/common';
import {
  type Observable,
  Subject,
  fromEvent,
  interval,
  map,
  merge,
  of,
  takeUntil,
} from 'rxjs';

const KEEPALIVE_INTERVAL_MS = 25_000;

@Injectable()
export class DomainEventsService implements OnModuleDestroy {
  private readonly events$ = new Subject<DomainEvent>();
  private readonly shutdown$ = new Subject<void>();

  emit(type: DomainEventType): void {
    this.events$.next({
      type,
      timestamp: new Date().toISOString(),
    });
  }

  stream(signal?: AbortSignal): Observable<MessageEvent> {
    const initial$ = of<MessageEvent>({
      type: SSE_CONNECTED_EVENT,
      data: { ok: true, timestamp: new Date().toISOString() },
    });

    const domain$ = this.events$.pipe(
      map(
        (event): MessageEvent => ({
          type: event.type,
          data: event,
        }),
      ),
    );

    const keepalive$ = interval(KEEPALIVE_INTERVAL_MS).pipe(
      map((): MessageEvent => ({ comment: 'keepalive' })),
    );

    const stream$ = merge(initial$, domain$, keepalive$).pipe(takeUntil(this.shutdown$));
    return signal ? stream$.pipe(takeUntil(fromEvent(signal, 'abort'))) : stream$;
  }

  onModuleDestroy(): void {
    this.shutdown$.next();
    this.shutdown$.complete();
    this.events$.complete();
  }
}
