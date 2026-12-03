import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, RefreshCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
  inventoryQueryOptions,
  locationsQueryOptions,
  productsQueryOptions,
  useAvailabilityQuery,
  useInventoryQuery,
  useLocationsQuery,
  useProductsQuery,
  useSeedScenarioMutation,
} from '@/lib/queries';

export const Route = createFileRoute('/')({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(productsQueryOptions()),
      context.queryClient.ensureQueryData(locationsQueryOptions()),
      context.queryClient.ensureQueryData(inventoryQueryOptions()),
    ]),
  component: OverviewPage,
});

function OverviewPage() {
  const productsQuery = useProductsQuery();
  const locationsQuery = useLocationsQuery();
  const inventoryQuery = useInventoryQuery();
  const seedMutation = useSeedScenarioMutation();

  const products = productsQuery.data ?? [];
  const locations = locationsQuery.data ?? [];
  const inventory = inventoryQuery.data ?? [];

  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const activeProductId = selectedProductId || products[0]?.id || '';

  const availabilityQuery = useAvailabilityQuery(activeProductId);
  const selectedProduct = products.find((p) => p.id === activeProductId);
  const locationMap = new Map(locations.map((l) => [l.id, l]));

  const visibleInventory = activeProductId
    ? inventory.filter((row) => row.productId === activeProductId)
    : inventory;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Stock overview</h1>
          <p className="text-sm text-muted-foreground">
            Live stock across active warehouses — available always equals on-hand minus reserved.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void productsQuery.refetch();
              void inventoryQuery.refetch();
              void availabilityQuery.refetch();
            }}
            className="active:scale-[0.98]"
          >
            <RefreshCw className="mr-1.5 size-3.5" />
            Refresh
          </Button>
          <Link to="/checkouts">
            <Button size="sm" className="active:scale-[0.98]">
              New checkout
              <ArrowRight className="ml-1.5 size-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      {products.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <div className="space-y-1">
              <p className="text-base font-medium">No products or warehouses yet</p>
              <p className="max-w-md text-sm text-muted-foreground">
                Load a sample product with four warehouses (two priority delivery zones and two
                fallback regions) or add your own in Inventory.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                onClick={() => seedMutation.mutate()}
                disabled={seedMutation.isPending}
                className="active:scale-[0.98]"
              >
                <Sparkles className="mr-1.5 size-4" />
                {seedMutation.isPending ? 'Loading…' : 'Load sample warehouses'}
              </Button>
              <Link to="/catalog">
                <Button variant="outline">Add manually</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Product availability</CardTitle>
                <CardDescription>Combined stock across active warehouses</CardDescription>
              </div>
              <div className="w-full sm:w-72">
                <Select
                  value={activeProductId}
                  onValueChange={(value) => {
                    if (value) setSelectedProductId(value);
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {selectedProduct
                        ? `${selectedProduct.name} (${selectedProduct.sku})`
                        : 'Select a product'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((product) => (
                      <SelectItem key={product.id} value={product.id}>
                        {product.name} ({product.sku})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid divide-y rounded-xl border bg-muted/20 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="px-5 py-4">
                  <div className="text-xs font-medium text-muted-foreground">On hand</div>
                  <div className="mt-1 text-3xl font-bold tabular-nums">
                    {availabilityQuery.data?.totalStock ?? '—'}
                  </div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-xs font-medium text-muted-foreground">Reserved</div>
                  <div className="mt-1 text-3xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
                    {availabilityQuery.data?.totalReserved ?? '—'}
                  </div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-xs font-medium text-muted-foreground">Available to sell</div>
                  <div className="mt-1 text-3xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {availabilityQuery.data?.available ?? '—'}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Warehouses holding this product</CardTitle>
              <CardDescription>
                Orders pick the lowest-priority matching pincode first, then fall back by city and
                state.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Warehouse</TableHead>
                    <TableHead>City / State</TableHead>
                    <TableHead>Delivery zones</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">On hand</TableHead>
                    <TableHead className="text-right">Reserved</TableHead>
                    <TableHead className="text-right">Available</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleInventory.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                        No stock added for this product yet. Add stock in{' '}
                        <Link to="/catalog" className="underline">
                          Inventory
                        </Link>
                        .
                      </TableCell>
                    </TableRow>
                  ) : (
                    visibleInventory.map((row) => {
                      const zones = locationMap.get(row.locationId)?.serviceZones ?? [];
                      return (
                        <TableRow key={row.id}>
                          <TableCell className="font-medium">{row.locationName}</TableCell>
                          <TableCell className="text-muted-foreground">
                            {row.city}, {row.state}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {zones.length > 0
                              ? zones.map((z) => `${z.pincode} (prio ${z.priority})`).join(', ')
                              : 'Fallback only'}
                          </TableCell>
                          <TableCell>
                            <Badge variant={row.isActive ? 'secondary' : 'outline'}>
                              {row.isActive ? 'Active' : 'Paused'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {row.stock}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {row.reserved}
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold tabular-nums">
                            {row.available}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
