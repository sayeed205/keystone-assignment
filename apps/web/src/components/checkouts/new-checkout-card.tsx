import { createCheckoutSchema, type ProductResponse } from '@keystone/contracts';
import { ChevronDown, Copy, KeyRound, Play, ShieldAlert } from 'lucide-react';
import { type FormEvent, useState } from 'react';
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
import { useStartCheckoutMutation } from '@/lib/queries';

function makeKey() {
  return `order-${crypto.randomUUID().slice(0, 8)}`;
}

interface NewCheckoutCardProps {
  products: ProductResponse[];
  activeProductId: string;
  onSelectProduct: (id: string) => void;
  onCreated: (checkoutId: string) => void;
  onError: (message: string | null) => void;
}

export function NewCheckoutCard({
  products,
  activeProductId,
  onSelectProduct,
  onCreated,
  onError,
}: NewCheckoutCardProps) {
  const startCheckout = useStartCheckoutMutation();
  const [quantity, setQuantity] = useState('2');
  const [deliveryPincode, setDeliveryPincode] = useState('560001');
  const [deliveryCity, setDeliveryCity] = useState('Bengaluru');
  const [deliveryState, setDeliveryState] = useState('Karnataka');
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [showIdempotencyTools, setShowIdempotencyTools] = useState(false);

  const selectedProduct = products.find((p) => p.id === activeProductId);

  const submitCheckout = async (qtyOverride?: number) => {
    onError(null);
    const parsed = createCheckoutSchema.safeParse({
      productId: activeProductId,
      quantity: qtyOverride ?? Number(quantity),
      deliveryPincode,
      deliveryCity,
      deliveryState,
    });
    if (!parsed.success) {
      onError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }
    try {
      const created = await startCheckout.mutateAsync({
        input: parsed.data,
        idempotencyKey,
      });
      onCreated(created.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Checkout request failed');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitCheckout();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>New checkout</CardTitle>
        <CardDescription>Creates a checkout ready to reserve stock.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Product</Label>
              <Select
                value={activeProductId}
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
  );
}
