import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { ApiLogPanel } from '@/components/api-log-panel';
import { CheckoutInspector } from '@/components/checkouts/checkout-inspector';
import { NewCheckoutCard } from '@/components/checkouts/new-checkout-card';
import { OrdersTable } from '@/components/checkouts/orders-table';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  checkoutsQueryOptions,
  locationsQueryOptions,
  productsQueryOptions,
  useAvailabilityQuery,
  useCheckoutsQuery,
  useLocationsQuery,
  useProductsQuery,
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

function CheckoutsPage() {
  const products = useProductsQuery().data ?? [];
  const locations = useLocationsQuery().data ?? [];
  const checkouts = useCheckoutsQuery().data ?? [];

  const locationMap = new Map(locations.map((l) => [l.id, l]));
  const productMap = new Map(products.map((p) => [p.id, p]));

  const [productId, setProductId] = useState('');
  const [selectedCheckoutId, setSelectedCheckoutId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeProductId = productId || products[0]?.id || '';
  const activeCheckoutId = selectedCheckoutId || checkouts[0]?.id || '';
  const hasAbandoned = checkouts.some((c) => c.status === 'ABANDONED');

  useEffect(() => {
    if (!hasAbandoned) {
      return;
    }
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasAbandoned]);

  const availabilityQuery = useAvailabilityQuery(activeProductId);
  const selectedCheckout = checkouts.find((c) => c.id === activeCheckoutId);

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
        <div className="space-y-6 lg:col-span-5">
          <NewCheckoutCard
            products={products}
            activeProductId={activeProductId}
            onSelectProduct={setProductId}
            onCreated={setSelectedCheckoutId}
            onError={setErrorMsg}
          />

          {selectedCheckout && (
            <CheckoutInspector
              checkout={selectedCheckout}
              productName={productMap.get(selectedCheckout.productId)?.name ?? 'Product'}
              locationName={
                selectedCheckout.locationId
                  ? (locationMap.get(selectedCheckout.locationId)?.name ??
                    selectedCheckout.locationId)
                  : null
              }
              nowMs={nowMs}
              onRunAction={handleAction}
            />
          )}
        </div>

        <div className="space-y-6 lg:col-span-7">
          <OrdersTable
            checkouts={checkouts}
            activeCheckoutId={activeCheckoutId}
            productMap={productMap}
            locationMap={locationMap}
            nowMs={nowMs}
            onSelectCheckout={setSelectedCheckoutId}
            onRunAction={handleAction}
          />

          <ApiLogPanel />
        </div>
      </div>
    </div>
  );
}
