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

export type DomainEventType = 'catalog.changed' | 'inventory.changed' | 'checkout.changed';

export interface DomainEvent {
  type: DomainEventType;
  timestamp: string;
}

export interface AbandonedCheckoutSignal {
  checkoutId: string;
  expiresAt: Date;
}

const KEEPALIVE_INTERVAL_MS = 25_000;

@Injectable()
export class DomainEventsService implements OnModuleDestroy {
  private readonly events$ = new Subject<DomainEvent>();
  private readonly abandonedSubject$ = new Subject<AbandonedCheckoutSignal>();
  private readonly resolvedSubject$ = new Subject<string>();
  private readonly shutdown$ = new Subject<void>();

  get abandoned$(): Observable<AbandonedCheckoutSignal> {
    return this.abandonedSubject$.asObservable();
  }

  get resolved$(): Observable<string> {
    return this.resolvedSubject$.asObservable();
  }

  emit(type: DomainEventType): void {
    this.events$.next({
      type,
      timestamp: new Date().toISOString(),
    });
  }

  notifyCheckoutAbandoned(checkoutId: string, expiresAt: Date): void {
    this.abandonedSubject$.next({ checkoutId, expiresAt });
  }

  notifyCheckoutResolved(checkoutId: string): void {
    this.resolvedSubject$.next(checkoutId);
  }

  stream(signal?: AbortSignal): Observable<MessageEvent> {
    const initial$ = of<MessageEvent>({
      type: 'connected',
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
    this.abandonedSubject$.complete();
    this.resolvedSubject$.complete();
  }
}
