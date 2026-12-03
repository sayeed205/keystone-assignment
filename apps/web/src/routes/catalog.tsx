import {
  addInventorySchema,
  createLocationSchema,
  createProductSchema,
  type ServiceZoneInput,
} from '@keystone/contracts';
import { createFileRoute } from '@tanstack/react-router';
import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ApiLogPanel } from '@/components/api-log-panel';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import { Switch } from '@/components/ui/switch';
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
  useAddInventoryMutation,
  useCreateLocationMutation,
  useCreateProductMutation,
  useInventoryQuery,
  useLocationsQuery,
  useProductsQuery,
  useToggleLocationStatusMutation,
} from '@/lib/queries';

export const Route = createFileRoute('/catalog')({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(productsQueryOptions()),
      context.queryClient.ensureQueryData(locationsQueryOptions()),
      context.queryClient.ensureQueryData(inventoryQueryOptions()),
    ]),
  component: CatalogPage,
});

function CatalogPage() {
  const productsQuery = useProductsQuery();
  const locationsQuery = useLocationsQuery();
  const inventoryQuery = useInventoryQuery();

  const createProduct = useCreateProductMutation();
  const createLocation = useCreateLocationMutation();
  const toggleLocation = useToggleLocationStatusMutation();
  const addInventory = useAddInventoryMutation();

  const products = productsQuery.data ?? [];
  const locations = locationsQuery.data ?? [];
  const inventory = inventoryQuery.data ?? [];

  const [sku, setSku] = useState('');
  const [productName, setProductName] = useState('');
  const [productErr, setProductErr] = useState<string | null>(null);

  const [locName, setLocName] = useState('');
  const [locCity, setLocCity] = useState('');
  const [locState, setLocState] = useState('');
  const [locActive, setLocActive] = useState(true);
  const [zones, setZones] = useState<Array<{ pincode: string; priority: string }>>([
    { pincode: '560001', priority: '1' },
  ]);
  const [locErr, setLocErr] = useState<string | null>(null);

  const [invProductId, setInvProductId] = useState('');
  const [invLocationId, setInvLocationId] = useState('');
  const [invQty, setInvQty] = useState('10');
  const [invErr, setInvErr] = useState<string | null>(null);

  const activeInvProductId = invProductId || products[0]?.id || '';
  const activeInvLocationId = invLocationId || locations[0]?.id || '';

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    setProductErr(null);
    const parsed = createProductSchema.safeParse({ sku, name: productName });
    if (!parsed.success) {
      setProductErr(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }
    try {
      const created = await createProduct.mutateAsync(parsed.data);
      setSku('');
      setProductName('');
      setInvProductId(created.id);
    } catch (err) {
      setProductErr(err instanceof Error ? err.message : 'Failed to create product');
    }
  };

  const handleCreateLocation = async (e: FormEvent) => {
    e.preventDefault();
    setLocErr(null);
    const serviceZones: ServiceZoneInput[] = zones
      .filter((z) => z.pincode.trim().length > 0)
      .map((z) => ({
        pincode: z.pincode.trim(),
        priority: Number(z.priority),
      }));

    const parsed = createLocationSchema.safeParse({
      name: locName,
      city: locCity,
      state: locState,
      isActive: locActive,
      serviceZones,
    });
    if (!parsed.success) {
      setLocErr(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }
    try {
      const created = await createLocation.mutateAsync(parsed.data);
      setLocName('');
      setLocCity('');
      setLocState('');
      setZones([{ pincode: '', priority: '1' }]);
      setInvLocationId(created.id);
    } catch (err) {
      setLocErr(err instanceof Error ? err.message : 'Failed to create location');
    }
  };

  const handleAddInventory = async (e: FormEvent) => {
    e.preventDefault();
    setInvErr(null);
    const parsed = addInventorySchema.safeParse({
      productId: activeInvProductId,
      locationId: activeInvLocationId,
      quantity: Number(invQty),
    });
    if (!parsed.success) {
      setInvErr(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }
    try {
      await addInventory.mutateAsync(parsed.data);
    } catch (err) {
      setInvErr(err instanceof Error ? err.message : 'Failed to add inventory');
    }
  };

  const selectedInvProduct = products.find((p) => p.id === activeInvProductId);
  const selectedInvLocation = locations.find((l) => l.id === activeInvLocationId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Catalog, Locations &amp; Inventory</h1>
        <p className="text-sm text-muted-foreground">
          Forms validate locally against shared <code className="font-mono">@keystone/contracts</code>{' '}
          Zod schemas before hitting NestJS.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Create Product */}
        <Card>
          <CardHeader>
            <CardTitle>Create Product</CardTitle>
            <CardDescription>Unique SKU + display name</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateProduct} className="space-y-4">
              {productErr && (
                <Alert variant="destructive">
                  <AlertDescription>{productErr}</AlertDescription>
                </Alert>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="sku">SKU</Label>
                <Input
                  id="sku"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="KEYSTONE-001"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prod-name">Product Name</Label>
                <Input
                  id="prod-name"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Mechanical Keyboard"
                />
              </div>
              <Button type="submit" className="w-full" disabled={createProduct.isPending}>
                {createProduct.isPending ? 'Creating...' : 'Create Product'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Create Location */}
        <Card>
          <CardHeader>
            <CardTitle>Create Warehouse Location</CardTitle>
            <CardDescription>City/state fallback metadata + service zones</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateLocation} className="space-y-3">
              {locErr && (
                <Alert variant="destructive">
                  <AlertDescription>{locErr}</AlertDescription>
                </Alert>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="loc-name">Name</Label>
                <Input
                  id="loc-name"
                  value={locName}
                  onChange={(e) => setLocName(e.target.value)}
                  placeholder="BLR Central Hub"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="loc-city">City</Label>
                  <Input
                    id="loc-city"
                    value={locCity}
                    onChange={(e) => setLocCity(e.target.value)}
                    placeholder="Bengaluru"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="loc-state">State</Label>
                  <Input
                    id="loc-state"
                    value={locState}
                    onChange={(e) => setLocState(e.target.value)}
                    placeholder="Karnataka"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between rounded-md border px-3 py-2">
                <Label htmlFor="loc-active" className="cursor-pointer">
                  Active for fulfillment
                </Label>
                <Switch
                  id="loc-active"
                  checked={locActive}
                  onCheckedChange={(checked) => setLocActive(Boolean(checked))}
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Service Zones (lowest priority wins)</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setZones((prev) => [...prev, { pincode: '', priority: '1' }])}
                  >
                    <Plus className="mr-1 size-3" />
                    Add Zone
                  </Button>
                </div>
                {zones.map((zone, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Input
                      placeholder="Pincode"
                      value={zone.pincode}
                      onChange={(e) =>
                        setZones((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, pincode: e.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Input
                      type="number"
                      min={0}
                      className="w-24"
                      placeholder="Priority"
                      value={zone.priority}
                      onChange={(e) =>
                        setZones((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, priority: e.target.value } : item,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setZones((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
              <Button type="submit" className="w-full" disabled={createLocation.isPending}>
                {createLocation.isPending ? 'Creating...' : 'Create Location'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Add Inventory */}
        <Card>
          <CardHeader>
            <CardTitle>Add Inventory</CardTitle>
            <CardDescription>Increment stock for a product at a location</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddInventory} className="space-y-4">
              {invErr && (
                <Alert variant="destructive">
                  <AlertDescription>{invErr}</AlertDescription>
                </Alert>
              )}
              <div className="space-y-1.5">
                <Label>Product</Label>
                <Select
                  value={activeInvProductId}
                  onValueChange={(v) => {
                    if (v) setInvProductId(v);
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {selectedInvProduct
                        ? `${selectedInvProduct.sku} — ${selectedInvProduct.name}`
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
                <Label>Location</Label>
                <Select
                  value={activeInvLocationId}
                  onValueChange={(v) => {
                    if (v) setInvLocationId(v);
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {selectedInvLocation
                        ? `${selectedInvLocation.name} (${selectedInvLocation.city})`
                        : 'Select location'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name} ({l.city})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inv-qty">Quantity to Add</Label>
                <Input
                  id="inv-qty"
                  type="number"
                  min={1}
                  value={invQty}
                  onChange={(e) => setInvQty(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={addInventory.isPending || !activeInvProductId || !activeInvLocationId}
              >
                {addInventory.isPending ? 'Adding...' : 'Add Stock'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Locations Table with Active Toggle */}
      <Card>
        <CardHeader>
          <CardTitle>Warehouse Locations</CardTitle>
          <CardDescription>Toggle active status to test fallback routing</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>City / State</TableHead>
                <TableHead>Service Zones</TableHead>
                <TableHead>Active</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {locations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground">
                    No locations created yet.
                  </TableCell>
                </TableRow>
              ) : (
                locations.map((loc) => (
                  <TableRow key={loc.id}>
                    <TableCell className="font-medium">{loc.name}</TableCell>
                    <TableCell>
                      {loc.city}, {loc.state}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {loc.serviceZones.length === 0 ? (
                          <span className="text-xs text-muted-foreground">None (fallback only)</span>
                        ) : (
                          loc.serviceZones.map((z) => (
                            <Badge key={z.pincode} variant="outline" className="font-mono text-xs">
                              {z.pincode}: p{z.priority}
                            </Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={loc.isActive}
                        disabled={toggleLocation.isPending}
                        onCheckedChange={(checked) =>
                          toggleLocation.mutate({ id: loc.id, isActive: Boolean(checked) })
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Location Inventory Snapshot */}
      <Card>
        <CardHeader>
          <CardTitle>Current Stock Ledger</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Location</TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                <TableHead className="text-right">Reserved</TableHead>
                <TableHead className="text-right">Available</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inventory.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    No inventory entries yet.
                  </TableCell>
                </TableRow>
              ) : (
                inventory.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{row.locationName}</TableCell>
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
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <ApiLogPanel />
    </div>
  );
}
