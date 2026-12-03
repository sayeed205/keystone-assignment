import type { CheckoutResponse } from '@keystone/contracts';
import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { CheckoutStatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  useExpireCheckoutsMutation,
  usePaymentOutcomeMutation,
  useReserveCheckoutMutation,
} from '@/lib/queries';

import { formatCountdown } from './format-countdown';

const RETRY_PRESETS = [
  { label: '10s', ms: 10_000 },
  { label: '1m', ms: 60_000 },
  { label: '15m', ms: 900_000 },
];

interface CheckoutInspectorProps {
  checkout: CheckoutResponse;
  productName: string;
  locationName: string | null;
  nowMs: number;
  onRunAction: (fn: () => Promise<unknown>) => Promise<void>;
}

export function CheckoutInspector({
  checkout,
  productName,
  locationName,
  nowMs,
  onRunAction,
}: CheckoutInspectorProps) {
  const reserveCheckout = useReserveCheckoutMutation();
  const paymentOutcome = usePaymentOutcomeMutation();
  const expireCheckouts = useExpireCheckoutsMutation();
  const [retryWindowMs, setRetryWindowMs] = useState(10_000);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Selected order</CardTitle>
          <CardDescription className="mt-0.5">
            {productName} · <span className="tabular-nums">{checkout.quantity} unit(s)</span> to{' '}
            {checkout.deliveryPincode}
          </CardDescription>
        </div>
        <CheckoutStatusBadge status={checkout.status} />
      </CardHeader>
      <CardContent className="space-y-4">
        {locationName && (
          <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            Assigned warehouse: <strong className="text-foreground">{locationName}</strong>
          </div>
        )}

        {checkout.status === 'INITIATED' && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Stock is not reserved yet. Reserve stock from the best matching warehouse before
              completing payment.
            </p>
            <Button
              className="w-full active:scale-[0.98]"
              disabled={reserveCheckout.isPending}
              onClick={() => onRunAction(() => reserveCheckout.mutateAsync(checkout.id))}
            >
              {reserveCheckout.isPending ? 'Reserving…' : 'Reserve stock'}
            </Button>
          </div>
        )}

        {(checkout.status === 'RESERVED' || checkout.status === 'ABANDONED') && (
          <div className="space-y-3">
            {checkout.status === 'ABANDONED' && (
              <div className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
                <span>Retry window</span>
                <strong className="font-mono tabular-nums">
                  {formatCountdown(checkout.expiresAt, nowMs)}
                </strong>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                className="flex-1 active:scale-[0.98]"
                disabled={paymentOutcome.isPending}
                onClick={() =>
                  onRunAction(() =>
                    paymentOutcome.mutateAsync({
                      checkoutId: checkout.id,
                      outcome: 'success',
                    }),
                  )
                }
              >
                {checkout.status === 'ABANDONED' ? 'Retry & complete payment' : 'Complete payment'}
              </Button>
              <Button
                variant="destructive"
                disabled={paymentOutcome.isPending}
                onClick={() =>
                  onRunAction(() =>
                    paymentOutcome.mutateAsync({
                      checkoutId: checkout.id,
                      outcome: 'failure',
                    }),
                  )
                }
              >
                Fail payment
              </Button>
            </div>

            {checkout.status === 'RESERVED' ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Drop window:</span>
                  {RETRY_PRESETS.map((preset) => (
                    <button
                      key={preset.ms}
                      type="button"
                      onClick={() => setRetryWindowMs(preset.ms)}
                      className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                        retryWindowMs === preset.ms
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={paymentOutcome.isPending}
                  onClick={() =>
                    onRunAction(() =>
                      paymentOutcome.mutateAsync({
                        checkoutId: checkout.id,
                        outcome: 'abandoned',
                        retryWindowMs,
                      }),
                    )
                  }
                >
                  Drop payment
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                disabled={expireCheckouts.isPending}
                onClick={() => onRunAction(() => expireCheckouts.mutateAsync())}
              >
                <RotateCcw className="mr-1.5 size-3.5" />
                Expire due checkouts now
              </Button>
            )}
          </div>
        )}

        {checkout.status === 'SUCCEEDED' && (
          <p className="text-sm text-muted-foreground">
            Payment completed — reserved units were deducted from on-hand stock.
          </p>
        )}
        {checkout.status === 'FAILED' && (
          <p className="text-sm text-muted-foreground">
            Payment failed — reserved stock was released immediately.
          </p>
        )}
        {checkout.status === 'EXPIRED' && (
          <p className="text-sm text-muted-foreground">
            Retry window expired — reserved stock was released back to available.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
