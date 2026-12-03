import type {
  AbandonCheckoutInput,
  AddInventoryInput,
  CreateCheckoutInput,
  CreateLocationInput,
  CreateProductInput,
} from '@keystone/contracts';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export const queryKeys = {
  health: ['health'] as const,
  products: ['products'] as const,
  locations: ['locations'] as const,
  inventory: ['inventory'] as const,
  availability: (productId: string) => ['products', productId, 'availability'] as const,
  checkouts: ['checkouts'] as const,
};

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
    refetchInterval: 5000,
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
    refetchInterval: 15_000,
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

function useInvalidateAll() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.products }),
      queryClient.invalidateQueries({ queryKey: queryKeys.locations }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
      queryClient.invalidateQueries({ queryKey: queryKeys.checkouts }),
    ]);
}

export function useCreateProductMutation() {
  const invalidateAll = useInvalidateAll();
  return useMutation({
    mutationFn: (input: CreateProductInput) => api.createProduct(input),
    onSuccess: invalidateAll,
  });
}

export function useCreateLocationMutation() {
  const invalidateAll = useInvalidateAll();
  return useMutation({
    mutationFn: (input: CreateLocationInput) => api.createLocation(input),
    onSuccess: invalidateAll,
  });
}

export function useToggleLocationStatusMutation() {
  const invalidateAll = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.setLocationStatus(id, isActive),
    onSuccess: invalidateAll,
  });
}

export function useAddInventoryMutation() {
  const invalidateAll = useInvalidateAll();
  return useMutation({
    mutationFn: (input: AddInventoryInput) => api.addInventory(input),
    onSuccess: invalidateAll,
  });
}

export function useStartCheckoutMutation() {
  const invalidateAll = useInvalidateAll();
  return useMutation({
    mutationFn: ({ input, idempotencyKey }: { input: CreateCheckoutInput; idempotencyKey: string }) =>
      api.startCheckout(input, idempotencyKey),
    onSuccess: invalidateAll,
  });
}

export function useReserveCheckoutMutation() {
  const invalidateAll = useInvalidateAll();
  return useMutation({
    mutationFn: (checkoutId: string) => api.reserveCheckout(checkoutId),
    onSuccess: invalidateAll,
  });
}

export function usePaymentOutcomeMutation() {
  const invalidateAll = useInvalidateAll();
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
    onSuccess: invalidateAll,
  });
}

export function useExpireCheckoutsMutation() {
  const invalidateAll = useInvalidateAll();
  return useMutation({
    mutationFn: () => api.expireAbandonedCheckouts(),
    onSuccess: invalidateAll,
  });
}

export function useSeedScenarioMutation() {
  const invalidateAll = useInvalidateAll();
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
    onSuccess: invalidateAll,
  });
}
