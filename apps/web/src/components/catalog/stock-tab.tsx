import {
  addInventorySchema,
  type InventoryItemResponse,
  type LocationResponse,
  type ProductResponse,
} from '@keystone/contracts';
import { type FormEvent, useState } from 'react';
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
import { useAddInventoryMutation } from '@/lib/queries';

interface StockTabProps {
  products: ProductResponse[];
  locations: LocationResponse[];
  inventory: InventoryItemResponse[];
  selectedProductId: string;
  selectedLocationId: string;
  onSelectProduct: (id: string) => void;
  onSelectLocation: (id: string) => void;
}

export function StockTab({
  products,
  locations,
  inventory,
  selectedProductId,
  selectedLocationId,
  onSelectProduct,
  onSelectLocation,
}: StockTabProps) {
  const addInventory = useAddInventoryMutation();
  const [qty, setQty] = useState('10');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const selectedLocation = locations.find((l) => l.id === selectedLocationId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsed = addInventorySchema.safeParse({
      productId: selectedProductId,
      locationId: selectedLocationId,
      quantity: Number(qty),
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }
    try {
      await addInventory.mutateAsync(parsed.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add stock');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Add stock to a warehouse</CardTitle>
          <CardDescription>Increases on-hand quantity at the selected location.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-3">
            {errorMsg && (
              <Alert variant="destructive">
                <AlertDescription>{errorMsg}</AlertDescription>
              </Alert>
            )}
            <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
              <div className="space-y-1.5 sm:col-span-4">
                <Label>Product</Label>
                <Select
                  value={selectedProductId}
                  onValueChange={(v) => {
                    if (v) onSelectProduct(v);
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

              <div className="space-y-1.5 sm:col-span-4">
                <Label>Warehouse</Label>
                <Select
                  value={selectedLocationId}
                  onValueChange={(v) => {
                    if (v) onSelectLocation(v);
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {selectedLocation
                        ? `${selectedLocation.name} (${selectedLocation.city})`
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
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  className="w-full active:scale-[0.98]"
                  disabled={addInventory.isPending || !selectedProductId || !selectedLocationId}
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
                    <TableCell className="text-right font-mono tabular-nums">{row.stock}</TableCell>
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
    </div>
  );
}
