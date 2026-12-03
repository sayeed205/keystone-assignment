import type { CheckoutResponse, LocationResponse, ProductResponse } from '@keystone/contracts';
import { RotateCcw } from 'lucide-react';
import { CheckoutStatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useExpireCheckoutsMutation } from '@/lib/queries';
import { formatCountdown } from './format-countdown';

interface OrdersTableProps {
  checkouts: CheckoutResponse[];
  activeCheckoutId: string;
  productMap: Map<string, ProductResponse>;
  locationMap: Map<string, LocationResponse>;
  nowMs: number;
  onSelectCheckout: (id: string) => void;
  onRunAction: (fn: () => Promise<unknown>) => Promise<void>;
}

export function OrdersTable({
  checkouts,
  activeCheckoutId,
  productMap,
  locationMap,
  nowMs,
  onSelectCheckout,
  onRunAction,
}: OrdersTableProps) {
  const expireCheckouts = useExpireCheckoutsMutation();
  const hasAbandoned = checkouts.some((c) => c.status === 'ABANDONED');

  return (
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
            onClick={() => onRunAction(() => expireCheckouts.mutateAsync())}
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
                    onClick={() => onSelectCheckout(c.id)}
                    className={`cursor-pointer transition-colors ${isSelected ? 'bg-muted/80' : ''}`}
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
  );
}
