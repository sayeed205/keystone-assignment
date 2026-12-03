import { createCheckoutSchema } from '@keystone/contracts';
import { createFileRoute } from '@tanstack/react-router';
import { Copy, KeyRound, Play, RotateCcw, ShieldAlert } from 'lucide-react';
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
  return `idem-${crypto.randomUUID().slice(0, 8)}`;
}

function formatCountdown(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return '—';
  const diff = new Date(expiresAt).getTime() - nowMs;
  if (diff <= 0) return 'Expired (pending sweep)';
  return `${Math.ceil(diff / 1000)}s left`;
}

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

  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('2');
  const [deliveryPincode, setDeliveryPincode] = useState('560001');
  const [deliveryCity, setDeliveryCity] = useState('Bengaluru');
  const [deliveryState, setDeliveryState] = useState('Karnataka');
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [retryWindowMs, setRetryWindowMs] = useState('10000');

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
          <h1 className="text-2xl font-bold tracking-tight">Checkout &amp; Reservation Lifecycle</h1>
          <p className="text-sm text-muted-foreground">
            Exercise idempotency keys, single-location reservation, payment state transitions, and
            retry-window expiry.
          </p>
        </div>
        {availabilityQuery.data && (
          <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
            <span>
              Stock: <strong className="font-mono">{availabilityQuery.data.totalStock}</strong>
            </span>
            <span>
              Reserved:{' '}
              <strong className="font-mono text-amber-600 dark:text-amber-400">
                {availabilityQuery.data.totalReserved}
              </strong>
            </span>
            <span>
              Available:{' '}
              <strong className="font-mono text-emerald-600 dark:text-emerald-400">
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

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Start Checkout */}
        <Card>
          <CardHeader>
            <CardTitle>1. Start Checkout (Idempotent)</CardTitle>
            <CardDescription>
              Creates checkout in <code className="font-mono">INITIATED</code> state without
              reserving yet
            </CardDescription>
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
                        {selectedProduct
                          ? `${selectedProduct.sku} — ${selectedProduct.name}`
                          : 'Select product'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {products.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.sku} — {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="co-qty">Quantity</Label>
                  <Input
                    id="co-qty"
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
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

              <div className="space-y-1.5">
                <Label htmlFor="co-idem">Idempotency-Key Header</Label>
                <div className="flex gap-2">
                  <Input
                    id="co-idem"
                    className="font-mono text-xs"
                    value={idempotencyKey}
                    onChange={(e) => setIdempotencyKey(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIdempotencyKey(makeKey())}
                  >
                    <KeyRound className="mr-1.5 size-3.5" />
                    New Key
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="submit" disabled={startCheckout.isPending || !activeProductId}>
                  <Play className="mr-1.5 size-3.5" />
                  Start Checkout
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={startCheckout.isPending || !activeProductId}
                  onClick={() => submitCheckout()}
                >
                  <Copy className="mr-1.5 size-3.5" />
                  Replay Same Key
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={startCheckout.isPending || !activeProductId}
                  onClick={() => submitCheckout(Number(quantity) + 1)}
                >
                  <ShieldAlert className="mr-1.5 size-3.5" />
                  Test Mismatch (qty + 1)
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Reserve & Payment Outcome */}
        <Card>
          <CardHeader>
            <CardTitle>2. Reserve &amp; Resolve Payment</CardTitle>
            <CardDescription>
              {selectedCheckout
                ? `Selected: ${selectedCheckout.id.slice(0, 8)}… (${selectedCheckout.status})`
                : 'Select or start a checkout below'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!selectedCheckout || reserveCheckout.isPending}
                onClick={() =>
                  selectedCheckout &&
                  handleAction(() => reserveCheckout.mutateAsync(selectedCheckout.id))
                }
              >
                Reserve Inventory
              </Button>
              <Button
                variant="outline"
                disabled={expireCheckouts.isPending}
                onClick={() => handleAction(() => expireCheckouts.mutateAsync())}
              >
                <RotateCcw className="mr-1.5 size-3.5" />
                Expire Abandoned Now
              </Button>
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-40 space-y-1">
                  <Label htmlFor="retry-ms" className="text-xs">
                    Abandoned Retry Window (ms)
                  </Label>
                  <Input
                    id="retry-ms"
                    type="number"
                    min={100}
                    value={retryWindowMs}
                    onChange={(e) => setRetryWindowMs(e.target.value)}
                  />
                </div>
                <Button
                  variant="secondary"
                  disabled={!selectedCheckout || paymentOutcome.isPending}
                  onClick={() =>
                    selectedCheckout &&
                    handleAction(() =>
                      paymentOutcome.mutateAsync({
                        checkoutId: selectedCheckout.id,
                        outcome: 'abandoned',
                        retryWindowMs: Number(retryWindowMs) || 10_000,
                      }),
                    )
                  }
                >
                  User-Dropped / Abandoned
                </Button>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  disabled={!selectedCheckout || paymentOutcome.isPending}
                  onClick={() =>
                    selectedCheckout &&
                    handleAction(() =>
                      paymentOutcome.mutateAsync({
                        checkoutId: selectedCheckout.id,
                        outcome: 'success',
                      }),
                    )
                  }
                >
                  Mark Payment Success
                </Button>
                <Button
                  variant="destructive"
                  disabled={!selectedCheckout || paymentOutcome.isPending}
                  onClick={() =>
                    selectedCheckout &&
                    handleAction(() =>
                      paymentOutcome.mutateAsync({
                        checkoutId: selectedCheckout.id,
                        outcome: 'failure',
                      }),
                    )
                  }
                >
                  Mark Payment Failed
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Checkouts Table */}
      <Card>
        <CardHeader>
          <CardTitle>Checkouts</CardTitle>
          <CardDescription>Click a row to select it for reservation or payment actions</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Qty</TableHead>
                <TableHead>Delivery Target</TableHead>
                <TableHead>Reserved Location</TableHead>
                <TableHead>Idempotency Key</TableHead>
                <TableHead>Retry Window</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {checkouts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground">
                    No checkouts yet.
                  </TableCell>
                </TableRow>
              ) : (
                checkouts.map((c) => {
                  const isSelected = c.id === activeCheckoutId;
                  return (
                    <TableRow
                      key={c.id}
                      onClick={() => setSelectedCheckoutId(c.id)}
                      className={`cursor-pointer ${isSelected ? 'bg-muted/70' : ''}`}
                    >
                      <TableCell className="font-mono text-xs">{c.id.slice(0, 8)}…</TableCell>
                      <TableCell>
                        <CheckoutStatusBadge status={c.status} />
                      </TableCell>
                      <TableCell className="font-mono">{c.quantity}</TableCell>
                      <TableCell>
                        {c.deliveryPincode} ({c.deliveryCity}, {c.deliveryState})
                      </TableCell>
                      <TableCell>
                        {c.locationId ? (locationMap.get(c.locationId)?.name ?? c.locationId) : '—'}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{c.idempotencyKey}</TableCell>
                      <TableCell className="font-mono text-xs">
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
  );
}
