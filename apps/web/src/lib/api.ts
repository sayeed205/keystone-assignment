import type {
  AbandonCheckoutInput,
  AddInventoryInput,
  CheckoutResponse,
  CreateCheckoutInput,
  CreateLocationInput,
  CreateProductInput,
  ExpireCheckoutsResponse,
  HealthResponse,
  InventoryItemResponse,
  LocationResponse,
  ProductAvailabilityResponse,
  ProductResponse,
} from '@keystone/contracts';

export interface ApiExchangeLog {
  id: string;
  method: string;
  path: string;
  status: number;
  ok: boolean;
  payload: unknown;
  timestamp: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(status: number, message: string, payload: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

type LogListener = (logs: ApiExchangeLog[]) => void;

const listeners = new Set<LogListener>();
let logs: ApiExchangeLog[] = [];

function recordLog(entry: ApiExchangeLog) {
  logs = [entry, ...logs].slice(0, 20);
  for (const listener of listeners) {
    listener(logs);
  }
}

export function subscribeApiLogs(listener: LogListener): () => void {
  listeners.add(listener);
  listener(logs);
  return () => {
    listeners.delete(listener);
  };
}

export function clearApiLogs() {
  logs = [];
  for (const listener of listeners) {
    listener(logs);
  }
}

async function requestApi<T>(
  path: string,
  options: RequestInit = {},
  trackLog = true,
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const rawText = await res.text();
  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = rawText;
    }
  }

  if (trackLog) {
    recordLog({
      id: crypto.randomUUID(),
      method,
      path: `/api${path}`,
      status: res.status,
      ok: res.ok,
      payload: parsed,
      timestamp: new Date().toISOString(),
    });
  }

  if (!res.ok) {
    const errObj = parsed as { message?: string | string[] } | null;
    const msg = Array.isArray(errObj?.message)
      ? errObj.message.join('; ')
      : (errObj?.message ?? `Request failed with HTTP ${res.status}`);
    throw new ApiError(res.status, msg, parsed);
  }

  return parsed as T;
}

export const api = {
  getHealth: () => requestApi<HealthResponse>('/health', {}, false),
  listProducts: () => requestApi<ProductResponse[]>('/products', {}, false),
  createProduct: (body: CreateProductInput) =>
    requestApi<ProductResponse>('/products', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listLocations: () => requestApi<LocationResponse[]>('/locations', {}, false),
  createLocation: (body: CreateLocationInput) =>
    requestApi<LocationResponse>('/locations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  setLocationStatus: (id: string, isActive: boolean) =>
    requestApi<LocationResponse>(`/locations/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),
  listInventory: (params?: { productId?: string; locationId?: string }) => {
    const search = new URLSearchParams();
    if (params?.productId) search.set('productId', params.productId);
    if (params?.locationId) search.set('locationId', params.locationId);
    const suffix = search.size > 0 ? `?${search.toString()}` : '';
    return requestApi<InventoryItemResponse[]>(`/inventory${suffix}`, {}, false);
  },
  addInventory: (body: AddInventoryInput) =>
    requestApi<InventoryItemResponse>('/inventory', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getProductAvailability: (productId: string) =>
    requestApi<ProductAvailabilityResponse>(`/products/${productId}/availability`, {}, false),
  listCheckouts: () => requestApi<CheckoutResponse[]>('/checkouts', {}, false),
  startCheckout: (body: CreateCheckoutInput, idempotencyKey: string) =>
    requestApi<CheckoutResponse>('/checkouts', {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(body),
    }),
  reserveCheckout: (id: string) =>
    requestApi<CheckoutResponse>(`/checkouts/${id}/reserve`, {
      method: 'POST',
    }),
  markPaymentSuccess: (id: string) =>
    requestApi<CheckoutResponse>(`/checkouts/${id}/payment-success`, {
      method: 'POST',
    }),
  markPaymentFailure: (id: string) =>
    requestApi<CheckoutResponse>(`/checkouts/${id}/payment-failure`, {
      method: 'POST',
    }),
  markPaymentAbandoned: (id: string, body?: AbandonCheckoutInput) =>
    requestApi<CheckoutResponse>(`/checkouts/${id}/payment-abandoned`, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }),
  expireAbandonedCheckouts: () =>
    requestApi<ExpireCheckoutsResponse>('/checkouts/expire', {
      method: 'POST',
    }),
};
