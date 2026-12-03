import { createCheckoutSchema } from '@keystone/contracts';
import { createFileRoute } from '@tanstack/react-router';
import { ChevronDown, Copy, KeyRound, Play, RotateCcw, ShieldAlert } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { ApiLogPanel } from '@/components/api-log-panel';
import { CheckoutStatusBadge } from '@/components/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  checkoutsQueryOptions,
  locationsQueryOptions,
  productsQueryOptions,
  useAvailabilityQuery,
  useCheckoutsQuery,
  useExpireCheckoutsMutation,
  useLocationsQuery,
  usePaymentOutcomeMutation,
  useProductsQuery,
  useReserveCheckoutMutation,
  useStartCheckoutMutation,
} from '@/lib/queries';

export const Route = createFileRoute('/checkouts')({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(productsQueryOptions()),
      context.queryClient.ensureQueryData(locationsQueryOptions()),
      context.queryClient.ensureQueryData(checkoutsQueryOptions()),
    ]),
  component: CheckoutsPage,
});

function makeKey() {
  return `order-${crypto.randomUUID().slice(0, 8)}`;
}

function formatCountdown(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return '—';
  const diff = new Date(expiresAt).getTime() - nowMs;
  if (diff <= 0) return 'Expired (pending release)';
  return `${Math.ceil(diff / 1000)}s left`;
}

const RETRY_PRESETS = [
  { label: '10s', ms: 10_000 },
  { label: '1m', ms: 60_000 },
  { label: '15m', ms: 900_000 },
];

function CheckoutsPage() {
  const productsQuery = useProductsQuery();
  const locationsQuery = useLocationsQuery();
  const checkoutsQuery = useCheckoutsQuery();

  const startCheckout = useStartCheckoutMutation();
  const reserveCheckout = useReserveCheckoutMutation();
  const paymentOutcome = usePaymentOutcomeMutation();
  const expireCheckouts = useExpireCheckoutsMutation();

  const products = productsQuery.data ?? [];
  const locations = locationsQuery.data ?? [];
  const checkouts = checkoutsQuery.data ?? [];
  const locationMap = new Map(locations.map((l) => [l.id, l]));
  const productMap = new Map(products.map((p) => [p.id, p]));

  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('2');
  const [deliveryPincode, setDeliveryPincode] = useState('560001');
  const [deliveryCity, setDeliveryCity] = useState('Bengaluru');
  const [deliveryState, setDeliveryState] = useState('Karnataka');
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [showIdempotencyTools, setShowIdempotencyTools] = useState(false);
  const [retryWindowMs, setRetryWindowMs] = useState(10_000);

  const [selectedCheckoutId, setSelectedCheckoutId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeProductId = productId || products[0]?.id || '';
  const activeCheckoutId = selectedCheckoutId || checkouts[0]?.id || '';

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const availabilityQuery = useAvailabilityQuery(activeProductId);
  const selectedProduct = products.find((p) => p.id === activeProductId);
  const selectedCheckout = checkouts.find((c) => c.id === activeCheckoutId);
  const hasAbandoned = checkouts.some((c) => c.status === 'ABANDONED');

  const submitCheckout = async (qtyOverride?: number) => {
    setErrorMsg(null);
    const parsed = createCheckoutSchema.safeParse({
      productId: activeProductId,
      quantity: qtyOverride ?? Number(quantity),
      deliveryPincode,
      deliveryCity,
      deliveryState,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }
    try {
      const created = await startCheckout.mutateAsync({
        input: parsed.data,
        idempotencyKey,
      });
      setSelectedCheckoutId(created.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout request failed');
    }
  };

  const handleStart = async (e: FormEvent) => {
    e.preventDefault();
    await submitCheckout();
  };

  const handleAction = async (fn: () => Promise<unknown>) => {
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Operation failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Checkouts</h1>
          <p className="text-sm text-muted-foreground">
            Start an order, reserve stock at one warehouse, and test payment outcomes.
          </p>
        </div>

        {availabilityQuery.data && (
          <div className="flex items-center gap-4 rounded-xl border bg-card px-4 py-2 text-xs">
            <span className="text-muted-foreground">
              On hand{' '}
              <strong className="ml-1 font-mono text-foreground tabular-nums">
                {availabilityQuery.data.totalStock}
              </strong>
            </span>
            <span className="text-muted-foreground">
              Reserved{' '}
              <strong className="ml-1 font-mono text-amber-600 tabular-nums dark:text-amber-400">
                {availabilityQuery.data.totalReserved}
              </strong>
            </span>
            <span className="text-muted-foreground">
              Available{' '}
              <strong className="ml-1 font-mono text-emerald-600 tabular-nums dark:text-emerald-400">
                {availabilityQuery.data.available}
              </strong>
            </span>
          </div>
        )}
      </div>

      {errorMsg && (
        <Alert variant="destructive">
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Start & Step-by-step Action Panel */}
        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>New checkout</CardTitle>
              <CardDescription>Creates a checkout ready to reserve stock.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleStart} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>Product</Label>
                    <Select
                      value={activeProductId}
                      onValueChange={(v) => {
                        if (v) setProductId(v);
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {selectedProduct ? selectedProduct.name : 'Select product'}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {products.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} ({p.sku})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="co-qty">Qty</Label>
                    <Input
                      id="co-qty"
                      type="number"
                      min={1}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="co-pin">Pincode</Label>
                    <Input
                      id="co-pin"
                      value={deliveryPincode}
                      onChange={(e) => setDeliveryPincode(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="co-city">City</Label>
                    <Input
                      id="co-city"
                      value={deliveryCity}
                      onChange={(e) => setDeliveryCity(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="co-state">State</Label>
                    <Input
                      id="co-state"
                      value={deliveryState}
                      onChange={(e) => setDeliveryState(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="submit"
                    disabled={startCheckout.isPending || !activeProductId}
                    className="active:scale-[0.98]"
                  >
                    <Play className="mr-1.5 size-3.5" />
                    {startCheckout.isPending ? 'Starting…' : 'Start checkout'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setIdempotencyKey(makeKey())}
                    title="Generate a fresh idempotency key for a new order"
                  >
                    <KeyRound className="mr-1.5 size-3.5" />
                    Fresh key
                  </Button>
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowIdempotencyTools((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    <ChevronDown
                      className={`size-3.5 transition-transform duration-150 ${
                        showIdempotencyTools ? 'rotate-180' : ''
                      }`}
                    />
                    Idempotency &amp; retry testing
                  </button>

                  {showIdempotencyTools && (
                    <div className="mt-2.5 space-y-2.5 rounded-lg border bg-muted/30 p-3">
                      <div className="space-y-1">
                        <Label htmlFor="co-idem" className="text-xs">
                          Idempotency-Key
                        </Label>
                        <Input
                          id="co-idem"
                          className="font-mono text-xs"
                          value={idempotencyKey}
                          onChange={(e) => setIdempotencyKey(e.target.value)}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={startCheckout.isPending || !activeProductId}
                          onClick={() => submitCheckout()}
                        >
                          <Copy className="mr-1.5 size-3.5" />
                          Retry same key
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={startCheckout.isPending || !activeProductId}
                          onClick={() => submitCheckout(Number(quantity) + 1)}
                        >
                          <ShieldAlert className="mr-1.5 size-3.5" />
                          Test changed qty
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>

          {selectedCheckout && (
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Selected order</CardTitle>
                  <CardDescription className="mt-0.5">
                    {productMap.get(selectedCheckout.productId)?.name ?? 'Product'} ·{' '}
                    <span className="tabular-nums">{selectedCheckout.quantity} unit(s)</span> to{' '}
                    {selectedCheckout.deliveryPincode}
                  </CardDescription>
                </div>
                <CheckoutStatusBadge status={selectedCheckout.status} />
              </CardHeader>
              <CardContent className="space-y-4">
                {selectedCheckout.locationId && (
                  <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                    Assigned warehouse:{' '}
                    <strong className="text-foreground">
                      {locationMap.get(selectedCheckout.locationId)?.name ??
                        selectedCheckout.locationId}
                    </strong>
                  </div>
                )}

                {selectedCheckout.status === 'INITIATED' && (
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      Stock is not reserved yet. Reserve stock from the best matching warehouse
                      before completing payment.
                    </p>
                    <Button
                      className="w-full active:scale-[0.98]"
                      disabled={reserveCheckout.isPending}
                      onClick={() =>
                        handleAction(() => reserveCheckout.mutateAsync(selectedCheckout.id))
                      }
                    >
                      {reserveCheckout.isPending ? 'Reserving…' : 'Reserve stock'}
                    </Button>
                  </div>
                )}

                {(selectedCheckout.status === 'RESERVED' ||
                  selectedCheckout.status === 'ABANDONED') && (
                  <div className="space-y-3">
                    {selectedCheckout.status === 'ABANDONED' && (
                      <div className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
                        <span>Retry window</span>
                        <strong className="font-mono tabular-nums">
                          {formatCountdown(selectedCheckout.expiresAt, nowMs)}
                        </strong>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button
                        className="flex-1 active:scale-[0.98]"
                        disabled={paymentOutcome.isPending}
                        onClick={() =>
                          handleAction(() =>
                            paymentOutcome.mutateAsync({
                              checkoutId: selectedCheckout.id,
                              outcome: 'success',
                            }),
                          )
                        }
                      >
                        {selectedCheckout.status === 'ABANDONED'
                          ? 'Retry & complete payment'
                          : 'Complete payment'}
                      </Button>
                      <Button
                        variant="destructive"
                        disabled={paymentOutcome.isPending}
                        onClick={() =>
                          handleAction(() =>
                            paymentOutcome.mutateAsync({
                              checkoutId: selectedCheckout.id,
                              outcome: 'failure',
                            }),
                          )
                        }
                      >
                        Fail payment
                      </Button>
                    </div>

                    {selectedCheckout.status === 'RESERVED' ? (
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
                            handleAction(() =>
                              paymentOutcome.mutateAsync({
                                checkoutId: selectedCheckout.id,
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
                        onClick={() => handleAction(() => expireCheckouts.mutateAsync())}
                      >
                        <RotateCcw className="mr-1.5 size-3.5" />
                        Expire due checkouts now
                      </Button>
                    )}
                  </div>
                )}

                {selectedCheckout.status === 'SUCCEEDED' && (
                  <p className="text-sm text-muted-foreground">
                    Payment completed — reserved units were deducted from on-hand stock.
                  </p>
                )}
                {selectedCheckout.status === 'FAILED' && (
                  <p className="text-sm text-muted-foreground">
                    Payment failed — reserved stock was released immediately.
                  </p>
                )}
                {selectedCheckout.status === 'EXPIRED' && (
                  <p className="text-sm text-muted-foreground">
                    Retry window expired — reserved stock was released back to available.
                  </p>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: Orders Table + Collapsed API Activity */}
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>Orders</CardTitle>
                <CardDescription>Select a row to reserve stock or resolve payment.</CardDescription>
              </div>
              {hasAbandoned && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={expireCheckouts.isPending}
                  onClick={() => handleAction(() => expireCheckouts.mutateAsync())}
                >
                  <RotateCcw className="mr-1.5 size-3.5" />
                  Expire due
                </Button>
              )}
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Status</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead>Destination</TableHead>
                    <TableHead>Warehouse</TableHead>
                    <TableHead className="text-right">Timer</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {checkouts.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                        No checkouts yet. Start one on the left.
                      </TableCell>
                    </TableRow>
                  ) : (
                    checkouts.map((c) => {
                      const isSelected = c.id === activeCheckoutId;
                      return (
                        <TableRow
                          key={c.id}
                          onClick={() => setSelectedCheckoutId(c.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-muted/80' : ''
                          }`}
                        >
                          <TableCell>
                            <CheckoutStatusBadge status={c.status} />
                          </TableCell>
                          <TableCell className="font-medium">
                            {productMap.get(c.productId)?.name ?? `${c.productId.slice(0, 8)}…`}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {c.quantity}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {c.deliveryPincode} · {c.deliveryCity}
                          </TableCell>
                          <TableCell className="text-xs">
                            {c.locationId ? (locationMap.get(c.locationId)?.name ?? '—') : '—'}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                            {c.status === 'ABANDONED' ? formatCountdown(c.expiresAt, nowMs) : '—'}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <ApiLogPanel />
        </div>
      </div>
    </div>
  );
}
