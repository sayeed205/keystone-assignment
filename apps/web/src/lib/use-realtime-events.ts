import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { queryKeys } from './queries';

export type StreamStatus = 'connecting' | 'connected' | 'reconnecting';

export function useRealtimeEvents(): StreamStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const hadDisconnectRef = useRef(false);

  useEffect(() => {
    const source = new EventSource('/api/events');

    const invalidateCatalog = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.products });
      void queryClient.invalidateQueries({ queryKey: queryKeys.locations });
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory });
    };

    const invalidateInventory = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory });
      void queryClient.invalidateQueries({ queryKey: queryKeys.products });
    };

    const invalidateCheckouts = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.checkouts });
      void queryClient.invalidateQueries({ queryKey: queryKeys.inventory });
      void queryClient.invalidateQueries({ queryKey: queryKeys.products });
    };

    source.addEventListener('connected', () => {
      setStatus('connected');
      if (hadDisconnectRef.current) {
        hadDisconnectRef.current = false;
        invalidateCatalog();
        invalidateCheckouts();
        void queryClient.invalidateQueries({ queryKey: queryKeys.health });
      }
    });

    source.addEventListener('catalog.changed', invalidateCatalog);
    source.addEventListener('inventory.changed', invalidateInventory);
    source.addEventListener('checkout.changed', invalidateCheckouts);

    source.onerror = () => {
      hadDisconnectRef.current = true;
      setStatus('reconnecting');
    };

    return () => {
      source.close();
    };
  }, [queryClient]);

  return status;
}
