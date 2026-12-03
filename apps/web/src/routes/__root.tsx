import { TanStackDevtools } from '@tanstack/react-devtools';
import type { QueryClient } from '@tanstack/react-query';
import { ReactQueryDevtoolsPanel } from '@tanstack/react-query-devtools';
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router';
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools';
import { Boxes, Clock, Layers, RefreshCw, ShoppingCart, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  useExpireCheckoutsMutation,
  useHealthQuery,
  useSeedScenarioMutation,
} from '@/lib/queries';

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

function RootLayout() {
  const health = useHealthQuery();
  const seedMutation = useSeedScenarioMutation();
  const expireMutation = useExpireCheckoutsMutation();
  const [banner, setBanner] = useState<string | null>(null);

  const handleSeed = async () => {
    setBanner(null);
    const product = await seedMutation.mutateAsync();
    setBanner(
      `Seeded "${product.sku}" across 4 warehouse locations (2 service zones + 2 fallbacks).`,
    );
  };

  const handleExpire = async () => {
    setBanner(null);
    const result = await expireMutation.mutateAsync();
    setBanner(
      result.expiredCount > 0
        ? `Expired ${result.expiredCount} abandoned checkout(s) and released their reserved stock.`
        : 'No abandoned checkouts have passed their retry window yet.',
    );
  };

  const navLinkClass =
    'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors text-muted-foreground hover:text-foreground hover:bg-muted [&.active]:bg-primary [&.active]:text-primary-foreground';

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <Layers className="size-5 text-primary" />
              <span>Keystone Inventory</span>
            </Link>
            <Separator orientation="vertical" className="hidden h-5 sm:block" />
            <nav className="flex items-center gap-1">
              <Link to="/" className={navLinkClass} activeOptions={{ exact: true }}>
                <Boxes className="size-4" />
                Overview
              </Link>
              <Link to="/catalog" className={navLinkClass}>
                <RefreshCw className="size-4" />
                Catalog &amp; Stock
              </Link>
              <Link to="/checkouts" className={navLinkClass}>
                <ShoppingCart className="size-4" />
                Checkouts
              </Link>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={health.data?.database === 'up' ? 'secondary' : 'destructive'}>
              DB: {health.data?.database ?? (health.isLoading ? 'checking' : 'down')}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              onClick={handleSeed}
              disabled={seedMutation.isPending}
            >
              <Sparkles className="mr-1.5 size-3.5" />
              {seedMutation.isPending ? 'Seeding...' : 'Seed Scenario'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={handleExpire}
              disabled={expireMutation.isPending}
            >
              <Clock className="mr-1.5 size-3.5" />
              {expireMutation.isPending ? 'Expiring...' : 'Expire Abandoned'}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {banner && (
          <Alert>
            <AlertDescription>{banner}</AlertDescription>
          </Alert>
        )}
        <Outlet />
      </main>

      {import.meta.env.DEV && (
        <TanStackDevtools
          plugins={[
            {
              name: 'TanStack Query',
              render: () => <ReactQueryDevtoolsPanel />,
            },
            {
              name: 'TanStack Router',
              render: () => <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
      )}
    </div>
  );
}
