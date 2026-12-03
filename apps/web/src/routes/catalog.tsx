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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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

  const [showNewWarehouse, setShowNewWarehouse] = useState(false);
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
      setShowNewWarehouse(false);
      setInvLocationId(created.id);
    } catch (err) {
      setLocErr(err instanceof Error ? err.message : 'Failed to create warehouse');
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
      setInvErr(err instanceof Error ? err.message : 'Failed to add stock');
    }
  };

  const selectedInvProduct = products.find((p) => p.id === activeInvProductId);
  const selectedInvLocation = locations.find((l) => l.id === activeInvLocationId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Inventory &amp; warehouses</h1>
        <p className="text-sm text-muted-foreground">
          Add stock, configure warehouse service zones, or register products.
        </p>
      </div>

      <Tabs defaultValue="stock" className="space-y-4">
        <TabsList>
          <TabsTrigger value="stock">Stock ({inventory.length})</TabsTrigger>
          <TabsTrigger value="warehouses">Warehouses ({locations.length})</TabsTrigger>
          <TabsTrigger value="products">Products ({products.length})</TabsTrigger>
        </TabsList>

        {/* Tab 1: Restock & Stock Ledger */}
        <TabsContent value="stock" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Add stock to a warehouse</CardTitle>
              <CardDescription>Increases on-hand quantity at the selected location.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddInventory} className="space-y-3">
                {invErr && (
                  <Alert variant="destructive">
                    <AlertDescription>{invErr}</AlertDescription>
                  </Alert>
                )}
                <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="space-y-1.5 sm:col-span-4">
                    <Label>Product</Label>
                    <Select
                      value={activeInvProductId}
                      onValueChange={(v) => {
                        if (v) setInvProductId(v);
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {selectedInvProduct ? selectedInvProduct.name : 'Select product'}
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

                  <div className="space-y-1.5 sm:col-span-4">
                    <Label>Warehouse</Label>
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
                            : 'Select warehouse'}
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

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="inv-qty">Quantity</Label>
                    <Input
                      id="inv-qty"
                      type="number"
                      min={1}
                      value={invQty}
                      onChange={(e) => setInvQty(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Button
                      type="submit"
                      className="w-full active:scale-[0.98]"
                      disabled={addInventory.isPending || !activeInvProductId || !activeInvLocationId}
                    >
                      {addInventory.isPending ? 'Adding…' : 'Add stock'}
                    </Button>
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Stock by warehouse</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Warehouse</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">On hand</TableHead>
                    <TableHead className="text-right">Reserved</TableHead>
                    <TableHead className="text-right">Available</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inventory.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                        No stock recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    inventory.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="font-medium">{row.locationName}</TableCell>
                        <TableCell>
                          {row.productName}{' '}
                          <span className="text-xs text-muted-foreground">({row.productSku})</span>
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
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Warehouses */}
        <TabsContent value="warehouses" className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Pause a warehouse to test fallback routing to city, state, or other active locations.
            </p>
            <Button
              size="sm"
              variant={showNewWarehouse ? 'outline' : 'default'}
              onClick={() => setShowNewWarehouse((prev) => !prev)}
            >
              {showNewWarehouse ? 'Cancel' : 'New warehouse'}
            </Button>
          </div>

          {showNewWarehouse && (
            <Card>
              <CardHeader>
                <CardTitle>New warehouse</CardTitle>
                <CardDescription>
                  Specify city and state for fallback matching, plus optional priority pincodes.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateLocation} className="space-y-4">
                  {locErr && (
                    <Alert variant="destructive">
                      <AlertDescription>{locErr}</AlertDescription>
                    </Alert>
                  )}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="loc-name">Warehouse name</Label>
                      <Input
                        id="loc-name"
                        value={locName}
                        onChange={(e) => setLocName(e.target.value)}
                        placeholder="BLR Central Hub"
                      />
                    </div>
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

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>Service zones (lower priority number is preferred)</Label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => setZones((prev) => [...prev, { pincode: '', priority: '1' }])}
                      >
                        <Plus className="mr-1 size-3" />
                        Add pincode
                      </Button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {zones.map((zone, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <Input
                            placeholder="Pincode (e.g. 560001)"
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
                            className="w-24 tabular-nums"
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
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2.5">
                      <Switch
                        id="loc-active"
                        checked={locActive}
                        onCheckedChange={(checked) => setLocActive(Boolean(checked))}
                      />
                      <Label htmlFor="loc-active" className="cursor-pointer">
                        Active for fulfillment
                      </Label>
                    </div>
                    <Button type="submit" disabled={createLocation.isPending}>
                      {createLocation.isPending ? 'Saving…' : 'Save warehouse'}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Warehouse</TableHead>
                    <TableHead>City / State</TableHead>
                    <TableHead>Service zones</TableHead>
                    <TableHead className="text-right">Active</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {locations.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                        No warehouses created yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    locations.map((loc) => (
                      <TableRow key={loc.id}>
                        <TableCell className="font-medium">{loc.name}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {loc.city}, {loc.state}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {loc.serviceZones.length === 0 ? (
                              <span className="text-xs text-muted-foreground">Fallback only</span>
                            ) : (
                              loc.serviceZones.map((z) => (
                                <Badge
                                  key={z.pincode}
                                  variant="outline"
                                  className="font-mono text-xs tabular-nums"
                                >
                                  {z.pincode} · prio {z.priority}
                                </Badge>
                              ))
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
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
        </TabsContent>

        {/* Tab 3: Products */}
        <TabsContent value="products" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>New product</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateProduct} className="space-y-3">
                {productErr && (
                  <Alert variant="destructive">
                    <AlertDescription>{productErr}</AlertDescription>
                  </Alert>
                )}
                <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
                  <div className="space-y-1.5 sm:col-span-4">
                    <Label htmlFor="sku">SKU</Label>
                    <Input
                      id="sku"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      placeholder="KEYSTONE-001"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-6">
                    <Label htmlFor="prod-name">Product name</Label>
                    <Input
                      id="prod-name"
                      value={productName}
                      onChange={(e) => setProductName(e.target.value)}
                      placeholder="Mechanical Keyboard"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="submit" className="w-full" disabled={createProduct.isPending}>
                      {createProduct.isPending ? 'Saving…' : 'Add product'}
                    </Button>
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead className="text-right">Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                        No products yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    products.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{p.name}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {p.sku}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                          {new Date(p.createdAt).toLocaleDateString()}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <ApiLogPanel />
    </div>
  );
}
