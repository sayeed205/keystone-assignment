import {
  type AbandonCheckoutInput,
  type AddInventoryInput,
  type CreateCheckoutInput,
  type CreateLocationInput,
  type CreateProductInput,
  type DomainEventType,
  SSE_CONNECTED_EVENT,
  domainEventTypes,
} from '@keystone/contracts';
import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';

export type StreamStatus = 'connecting' | 'connected' | 'reconnecting';

export const queryKeys = {
  health: ['health'] as const,
  products: ['products'] as const,
  locations: ['locations'] as const,
  inventory: ['inventory'] as const,
  availabilityRoot: ['availability'] as const,
  availability: (productId: string) => ['availability', productId] as const,
  checkouts: ['checkouts'] as const,
};

let realtimeConnected = false;

function invalidateForDomainEvent(queryClient: QueryClient, type: DomainEventType) {
  switch (type) {
    case 'catalog.changed':
      void queryClient.invalidateQueries({ queryKey: queryKeys.products });
      void queryClient.invalidateQueries({ queryKey: queryKeys.locations });
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory });
      void queryClient.invalidateQueries({ queryKey: queryKeys.availabilityRoot });
      break;
    case 'inventory.changed':
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory });
      void queryClient.invalidateQueries({ queryKey: queryKeys.availabilityRoot });
      break;
    case 'checkout.changed':
      void queryClient.invalidateQueries({ queryKey: queryKeys.checkouts });
      break;
  }
}

export function useRealtimeEvents(): StreamStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const hadDisconnectRef = useRef(false);

  useEffect(() => {
    const source = new EventSource('/api/events');

    source.addEventListener(SSE_CONNECTED_EVENT, () => {
      realtimeConnected = true;
      setStatus('connected');
      if (hadDisconnectRef.current) {
        hadDisconnectRef.current = false;
        for (const eventType of domainEventTypes) {
          invalidateForDomainEvent(queryClient, eventType);
        }
        void queryClient.invalidateQueries({ queryKey: queryKeys.health });
      }
    });

    const listeners = domainEventTypes.map((eventType) => {
      const handler = () => invalidateForDomainEvent(queryClient, eventType);
      source.addEventListener(eventType, handler);
      return [eventType, handler] as const;
    });

    source.onerror = () => {
      realtimeConnected = false;
      hadDisconnectRef.current = true;
      setStatus('reconnecting');
    };

    return () => {
      realtimeConnected = false;
      for (const [eventType, handler] of listeners) {
        source.removeEventListener(eventType, handler);
      }
      source.close();
    };
  }, [queryClient]);

  return status;
}

export const productsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.products,
    queryFn: api.listProducts,
  });

export const locationsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.locations,
    queryFn: api.listLocations,
  });

export const inventoryQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.inventory,
    queryFn: () => api.listInventory(),
  });

export const checkoutsQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.checkouts,
    queryFn: api.listCheckouts,
  });

export const availabilityQueryOptions = (productId: string) =>
  queryOptions({
    queryKey: queryKeys.availability(productId),
    queryFn: () => api.getProductAvailability(productId),
    enabled: Boolean(productId),
  });

export const healthQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.health,
    queryFn: api.getHealth,
    staleTime: 60_000,
  });

export function useProductsQuery() {
  return useQuery(productsQueryOptions());
}

export function useLocationsQuery() {
  return useQuery(locationsQueryOptions());
}

export function useInventoryQuery() {
  return useQuery(inventoryQueryOptions());
}

export function useCheckoutsQuery() {
  return useQuery(checkoutsQueryOptions());
}

export function useAvailabilityQuery(productId: string) {
  return useQuery(availabilityQueryOptions(productId));
}

export function useHealthQuery() {
  return useQuery(healthQueryOptions());
}

function useFallbackInvalidation(events: DomainEventType[]) {
  const queryClient = useQueryClient();
  return () => {
    if (realtimeConnected) {
      return;
    }
    for (const eventType of events) {
      invalidateForDomainEvent(queryClient, eventType);
    }
  };
}

export function useCreateProductMutation() {
  const onSettledSync = useFallbackInvalidation(['catalog.changed']);
  return useMutation({
    mutationFn: (input: CreateProductInput) => api.createProduct(input),
    onSuccess: onSettledSync,
  });
}

export function useCreateLocationMutation() {
  const onSettledSync = useFallbackInvalidation(['catalog.changed']);
  return useMutation({
    mutationFn: (input: CreateLocationInput) => api.createLocation(input),
    onSuccess: onSettledSync,
  });
}

export function useToggleLocationStatusMutation() {
  const onSettledSync = useFallbackInvalidation(['catalog.changed']);
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.setLocationStatus(id, isActive),
    onSuccess: onSettledSync,
  });
}

export function useAddInventoryMutation() {
  const onSettledSync = useFallbackInvalidation(['inventory.changed']);
  return useMutation({
    mutationFn: (input: AddInventoryInput) => api.addInventory(input),
    onSuccess: onSettledSync,
  });
}

export function useStartCheckoutMutation() {
  const onSettledSync = useFallbackInvalidation(['checkout.changed']);
  return useMutation({
    mutationFn: ({ input, idempotencyKey }: { input: CreateCheckoutInput; idempotencyKey: string }) =>
      api.startCheckout(input, idempotencyKey),
    onSuccess: onSettledSync,
  });
}

export function useReserveCheckoutMutation() {
  const onSettledSync = useFallbackInvalidation(['checkout.changed', 'inventory.changed']);
  return useMutation({
    mutationFn: (checkoutId: string) => api.reserveCheckout(checkoutId),
    onSuccess: onSettledSync,
  });
}

export function usePaymentOutcomeMutation() {
  const onSettledSync = useFallbackInvalidation(['checkout.changed', 'inventory.changed']);
  return useMutation({
    mutationFn: ({
      checkoutId,
      outcome,
      retryWindowMs,
    }: {
      checkoutId: string;
      outcome: 'success' | 'failure' | 'abandoned';
      retryWindowMs?: number;
    }) => {
      if (outcome === 'success') return api.markPaymentSuccess(checkoutId);
      if (outcome === 'failure') return api.markPaymentFailure(checkoutId);
      const body: AbandonCheckoutInput = retryWindowMs ? { retryWindowMs } : undefined;
      return api.markPaymentAbandoned(checkoutId, body);
    },
    onSuccess: onSettledSync,
  });
}

export function useExpireCheckoutsMutation() {
  const onSettledSync = useFallbackInvalidation(['checkout.changed', 'inventory.changed']);
  return useMutation({
    mutationFn: () => api.expireAbandonedCheckouts(),
    onSuccess: onSettledSync,
  });
}

export function useSeedScenarioMutation() {
  const onSettledSync = useFallbackInvalidation(['catalog.changed', 'inventory.changed']);
  return useMutation({
    mutationFn: async () => {
      const suffix = Math.floor(1000 + Math.random() * 9000);
      const product = await api.createProduct({
        sku: `KEYSTONE-${suffix}`,
        name: `Studio Headphones #${suffix}`,
      });
      const [szPrimary, szSecondary, fallbackCity, fallbackState] = await Promise.all([
        api.createLocation({
          name: 'BLR Indiranagar (Prio 1)',
          city: 'Bengaluru',
          state: 'Karnataka',
          isActive: true,
          serviceZones: [{ pincode: '560001', priority: 1 }],
        }),
        api.createLocation({
          name: 'BLR Whitefield (Prio 2)',
          city: 'Bengaluru',
          state: 'Karnataka',
          isActive: true,
          serviceZones: [{ pincode: '560001', priority: 2 }],
        }),
        api.createLocation({
          name: 'BLR Electronic City (Fallback City)',
          city: 'Bengaluru',
          state: 'Karnataka',
          isActive: true,
          serviceZones: [],
        }),
        api.createLocation({
          name: 'Mysuru Regional (Fallback State)',
          city: 'Mysuru',
          state: 'Karnataka',
          isActive: true,
          serviceZones: [],
        }),
      ]);

      await Promise.all([
        api.addInventory({ productId: product.id, locationId: szPrimary.id, quantity: 3 }),
        api.addInventory({ productId: product.id, locationId: szSecondary.id, quantity: 6 }),
        api.addInventory({ productId: product.id, locationId: fallbackCity.id, quantity: 8 }),
        api.addInventory({ productId: product.id, locationId: fallbackState.id, quantity: 10 }),
      ]);

      return product;
    },
    onSuccess: onSettledSync,
  });
}
