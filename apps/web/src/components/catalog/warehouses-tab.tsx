import {
  createLocationSchema,
  type LocationResponse,
  type ServiceZoneInput,
} from '@keystone/contracts';
import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useCreateLocationMutation, useToggleLocationStatusMutation } from '@/lib/queries';

interface WarehousesTabProps {
  locations: LocationResponse[];
  onLocationCreated: (id: string) => void;
}

export function WarehousesTab({ locations, onLocationCreated }: WarehousesTabProps) {
  const createLocation = useCreateLocationMutation();
  const toggleLocation = useToggleLocationStatusMutation();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [zones, setZones] = useState<Array<{ pincode: string; priority: string }>>([
    { pincode: '560001', priority: '1' },
  ]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const serviceZones: ServiceZoneInput[] = zones
      .filter((z) => z.pincode.trim().length > 0)
      .map((z) => ({
        pincode: z.pincode.trim(),
        priority: Number(z.priority),
      }));

    const parsed = createLocationSchema.safeParse({
      name,
      city,
      state,
      isActive,
      serviceZones,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }
    try {
      const created = await createLocation.mutateAsync(parsed.data);
      setName('');
      setCity('');
      setState('');
      setZones([{ pincode: '', priority: '1' }]);
      setShowForm(false);
      onLocationCreated(created.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create warehouse');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Pause a warehouse to test fallback routing to city, state, or other active locations.
        </p>
        <Button
          size="sm"
          variant={showForm ? 'outline' : 'default'}
          onClick={() => setShowForm((prev) => !prev)}
        >
          {showForm ? 'Cancel' : 'New warehouse'}
        </Button>
      </div>

      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle>New warehouse</CardTitle>
            <CardDescription>
              Specify city and state for fallback matching, plus optional priority pincodes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <Alert variant="destructive">
                  <AlertDescription>{errorMsg}</AlertDescription>
                </Alert>
              )}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="loc-name">Warehouse name</Label>
                  <Input
                    id="loc-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="BLR Central Hub"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="loc-city">City</Label>
                  <Input
                    id="loc-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Bengaluru"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="loc-state">State</Label>
                  <Input
                    id="loc-state"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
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
                    checked={isActive}
                    onCheckedChange={(checked) => setIsActive(Boolean(checked))}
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
    </div>
  );
}
