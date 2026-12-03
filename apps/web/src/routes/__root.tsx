import { TanStackDevtools } from '@tanstack/react-devtools';
import type { QueryClient } from '@tanstack/react-query';
import { ReactQueryDevtoolsPanel } from '@tanstack/react-query-devtools';
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router';
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools';
import { Boxes, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useHealthQuery, useRealtimeEvents, useSeedScenarioMutation } from '@/lib/queries';

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

function RootLayout() {
  const health = useHealthQuery();
  const streamStatus = useRealtimeEvents();
  const seedMutation = useSeedScenarioMutation();
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; message: string } | null>(null);

  const handleSeed = async () => {
    setNotice(null);
    try {
      const product = await seedMutation.mutateAsync();
      setNotice({
        kind: 'info',
        message: `Loaded sample product "${product.name}" with 4 warehouse locations.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Failed to load sample warehouses',
      });
    }
  };

  const navLinkClass =
    'inline-flex items-center rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground transition-[color,background-color] duration-150 hover:text-foreground hover:bg-muted [&.active]:bg-primary [&.active]:text-primary-foreground';

  const dbDown = health.isError || health.data?.database === 'down';
  const live = streamStatus === 'connected' && !dbDown;
  const statusLabel = dbDown
    ? 'Offline'
    : streamStatus === 'connected'
      ? 'Live'
      : streamStatus === 'reconnecting'
        ? 'Reconnecting'
        : 'Connecting';

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-5">
            <Link to="/" className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <Boxes className="size-5 text-primary" />
              <span>Keystone</span>
            </Link>
            <nav className="flex items-center gap-1">
              <Link to="/" className={navLinkClass} activeOptions={{ exact: true }}>
                Overview
              </Link>
              <Link to="/catalog" className={navLinkClass}>
                Inventory
              </Link>
              <Link to="/checkouts" className={navLinkClass}>
                Checkouts
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span
              className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex"
              title="Real-time Server-Sent Events connection"
            >
              <span
                className={`size-2 rounded-full ${
                  live ? 'bg-emerald-500' : dbDown ? 'bg-red-500' : 'bg-amber-400'
                }`}
              />
              {statusLabel}
            </span>

            <Button
              size="sm"
              variant="outline"
              onClick={handleSeed}
              disabled={seedMutation.isPending}
              className="active:scale-[0.98]"
            >
              <Sparkles className="mr-1.5 size-3.5" />
              {seedMutation.isPending ? 'Loading…' : 'Load demo data'}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {notice && (
          <Alert variant={notice.kind === 'error' ? 'destructive' : 'default'}>
            <AlertDescription>{notice.message}</AlertDescription>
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
