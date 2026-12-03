import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiLogPanel } from '@/components/api-log-panel';
import { ProductsTab } from '@/components/catalog/products-tab';
import { StockTab } from '@/components/catalog/stock-tab';
import { WarehousesTab } from '@/components/catalog/warehouses-tab';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  inventoryQueryOptions,
  locationsQueryOptions,
  productsQueryOptions,
  useInventoryQuery,
  useLocationsQuery,
  useProductsQuery,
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
  const products = useProductsQuery().data ?? [];
  const locations = useLocationsQuery().data ?? [];
  const inventory = useInventoryQuery().data ?? [];

  const [invProductId, setInvProductId] = useState('');
  const [invLocationId, setInvLocationId] = useState('');

  const activeInvProductId = invProductId || products[0]?.id || '';
  const activeInvLocationId = invLocationId || locations[0]?.id || '';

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

        <TabsContent value="stock">
          <StockTab
            products={products}
            locations={locations}
            inventory={inventory}
            selectedProductId={activeInvProductId}
            selectedLocationId={activeInvLocationId}
            onSelectProduct={setInvProductId}
            onSelectLocation={setInvLocationId}
          />
        </TabsContent>

        <TabsContent value="warehouses">
          <WarehousesTab locations={locations} onLocationCreated={setInvLocationId} />
        </TabsContent>

        <TabsContent value="products">
          <ProductsTab products={products} onProductCreated={setInvProductId} />
        </TabsContent>
      </Tabs>

      <ApiLogPanel />
    </div>
  );
}
