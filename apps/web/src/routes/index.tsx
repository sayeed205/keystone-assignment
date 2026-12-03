import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { CheckoutStatusBadge } from '@/components/status-badge';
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
  checkoutsQueryOptions,
  inventoryQueryOptions,
  locationsQueryOptions,
  productsQueryOptions,
  useAvailabilityQuery,
  useCheckoutsQuery,
  useInventoryQuery,
  useLocationsQuery,
  useProductsQuery,
} from '@/lib/queries';

export const Route = createFileRoute('/')({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(productsQueryOptions()),
      context.queryClient.ensureQueryData(locationsQueryOptions()),
      context.queryClient.ensureQueryData(inventoryQueryOptions()),
      context.queryClient.ensureQueryData(checkoutsQueryOptions()),
    ]),
  component: OverviewPage,
});

function OverviewPage() {
  const productsQuery = useProductsQuery();
  const locationsQuery = useLocationsQuery();
  const inventoryQuery = useInventoryQuery();
  const checkoutsQuery = useCheckoutsQuery();

  const products = productsQuery.data ?? [];
  const locations = locationsQuery.data ?? [];
  const inventory = inventoryQuery.data ?? [];
  const checkouts = checkoutsQuery.data ?? [];

  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const activeProductId = selectedProductId || products[0]?.id || '';

  const availabilityQuery = useAvailabilityQuery(activeProductId);
  const selectedProduct = products.find((p) => p.id === activeProductId);
  const locationMap = new Map(locations.map((l) => [l.id, l]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Inventory &amp; Availability Overview</h1>
          <p className="text-sm text-muted-foreground">
            Real-time invariants: <code className="font-mono">available = stock − reserved</code>{' '}
            across active warehouse locations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void productsQuery.refetch();
              void inventoryQuery.refetch();
              void checkoutsQuery.refetch();
              void availabilityQuery.refetch();
            }}
          >
            <RefreshCw className="mr-1.5 size-3.5" />
            Refresh
          </Button>
          <Link to="/checkouts">
            <Button size="sm">
              Simulate Checkout
              <ArrowRight className="ml-1.5 size-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      {/* Product Availability Summary */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Product Availability</CardTitle>
            <CardDescription>Aggregated totals across active warehouse locations</CardDescription>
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
                    ? `${selectedProduct.sku} — ${selectedProduct.name}`
                    : 'Select a product'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {products.map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    {product.sku} — {product.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {products.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              No products yet. Click <strong>Seed Scenario</strong> in the top bar or create one in{' '}
              <Link to="/catalog" className="underline">
                Catalog &amp; Stock
              </Link>
              .
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border bg-muted/30 p-4">
                <div className="text-xs font-medium text-muted-foreground uppercase">Total Stock</div>
                <div className="mt-1 text-3xl font-bold">
                  {availabilityQuery.data?.totalStock ?? '—'}
                </div>
              </div>
              <div className="rounded-lg border bg-muted/30 p-4">
                <div className="text-xs font-medium text-muted-foreground uppercase">Reserved</div>
                <div className="mt-1 text-3xl font-bold text-amber-600 dark:text-amber-400">
                  {availabilityQuery.data?.totalReserved ?? '—'}
                </div>
              </div>
              <div className="rounded-lg border bg-muted/30 p-4">
                <div className="text-xs font-medium text-muted-foreground uppercase">Available</div>
                <div className="mt-1 text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                  {availabilityQuery.data?.available ?? '—'}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Location-Level Inventory Table */}
      <Card>
        <CardHeader>
          <CardTitle>Location-Level Inventory</CardTitle>
          <CardDescription>
            Stock, reserved, and available counts per warehouse and product
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Location</TableHead>
                <TableHead>City / State</TableHead>
                <TableHead>Service Zones</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                <TableHead className="text-right">Reserved</TableHead>
                <TableHead className="text-right">Available</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inventory.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground">
                    No inventory records found.
                  </TableCell>
                </TableRow>
              ) : (
                inventory.map((row) => {
                  const zones = locationMap.get(row.locationId)?.serviceZones ?? [];
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.locationName}</TableCell>
                      <TableCell>
                        {row.city}, {row.state}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {zones.length > 0
                          ? zones.map((z) => `${z.pincode} (p${z.priority})`).join(', ')
                          : 'Fallback only'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={row.isActive ? 'secondary' : 'outline'}>
                          {row.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-xs">{row.productSku}</span> —{' '}
                        {row.productName}
                      </TableCell>
                      <TableCell className="text-right font-mono">{row.stock}</TableCell>
                      <TableCell className="text-right font-mono">{row.reserved}</TableCell>
                      <TableCell className="text-right font-mono font-semibold">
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

      {/* Recent Checkouts Snapshot */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Checkouts</CardTitle>
            <CardDescription>Latest reservation &amp; payment outcomes</CardDescription>
          </div>
          <Link to="/checkouts">
            <Button variant="outline" size="sm">
              Manage Checkouts
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Checkout ID</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Qty</TableHead>
                <TableHead>Delivery</TableHead>
                <TableHead>Assigned Location</TableHead>
                <TableHead>Idempotency Key</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {checkouts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    No checkouts yet.
                  </TableCell>
                </TableRow>
              ) : (
                checkouts.slice(0, 8).map((c) => (
                  <TableRow key={c.id}>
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
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
