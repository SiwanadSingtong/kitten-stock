'use client';

import { useMemo } from 'react';
import useSWR, { mutate } from 'swr';
import { useInventory } from '@/context/InventoryContext';
import { getProductStockHealth } from '@/lib/format';
import {
  type InventorySearchRequestBody,
  type InventorySearchResponseBody,
  type InventorySearchScope,
  searchInventoryBackend,
} from '@/lib/inventorySearchApi';
import { useDebounce } from '@/lib/useDebounce';
import type { ProductItem } from '@/types/inventory';

export const INVENTORY_SEARCH_CACHE_PREFIX = 'kitten-stock-search';

export function invalidateInventorySearchCache(scope?: InventorySearchScope) {
  return mutate(
    (key) => {
      if (!Array.isArray(key) || key[0] !== INVENTORY_SEARCH_CACHE_PREFIX) return false;
      if (!scope) return true;
      return key[3] === scope;
    },
    undefined,
    { revalidate: true }
  );
}

interface UseInventorySearchOptions {
  scope: InventorySearchScope;
  query: string;
  category?: string;
  status?: string;
  type?: string;
  page?: number;
  limit?: number;
  debounceMs?: number;
}

export function useInventorySearch<T>({
  scope,
  query,
  category = 'all',
  status = 'all',
  type = 'all',
  page = 1,
  limit = 150,
  debounceMs = 300,
}: UseInventorySearchOptions) {
  const { authUser, activeInventoryId, store, storeRevision } = useInventory();
  const { debouncedValue: debouncedQuery, isDebouncing } = useDebounce(query, debounceMs);
  const trimmedQuery = debouncedQuery.trim();

  // Smart Cache Rule:
  // When query is empty, fetch/cache the full 'all' list for the active inventory once,
  // then filter tabs/categories/status instantaneously on the client (0 API calls).
  const effectiveCategoryForApi = trimmedQuery === '' ? 'all' : category;
  const effectiveStatusForApi = trimmedQuery === '' ? 'all' : status;
  const effectiveTypeForApi = trimmedQuery === '' ? 'all' : type;

  const requestBody = useMemo<InventorySearchRequestBody>(
    () => ({
      inventoryId: activeInventoryId,
      scope,
      query: trimmedQuery,
      filters: {
        category: effectiveCategoryForApi,
        status: effectiveStatusForApi,
        type: effectiveTypeForApi,
      },
      pagination: { page, limit },
      sort: { field: 'updatedAt', direction: 'desc' },
    }),
    [
      activeInventoryId,
      scope,
      trimmedQuery,
      effectiveCategoryForApi,
      effectiveStatusForApi,
      effectiveTypeForApi,
      page,
      limit,
    ]
  );

  const swrKey = [
    INVENTORY_SEARCH_CACHE_PREFIX,
    authUser?.id || 'local',
    activeInventoryId,
    scope,
    trimmedQuery,
    effectiveCategoryForApi,
    effectiveStatusForApi,
    effectiveTypeForApi,
    page,
    limit,
    storeRevision,
  ] as const;

  const { data: response, isLoading, isValidating, error } = useSWR<InventorySearchResponseBody<T>>(
    swrKey,
    () =>
      searchInventoryBackend<T>(requestBody, {
        useSupabaseRpc: Boolean(authUser),
        localFallbackStore: store,
      }),
    {
      revalidateIfStale: false,
      revalidateOnFocus: false,
      keepPreviousData: true,
      dedupingInterval: 60_000,
    }
  );

  const items = useMemo<T[]>(() => {
    const rawItems = response?.data || [];
    if (trimmedQuery !== '') return rawItems;

    return rawItems.filter((item) => {
      const rec = item as Record<string, unknown>;
      if (scope === 'products') {
        if (category !== 'all' && rec.categoryId !== category) return false;
        if (status !== 'all') {
          const health = getProductStockHealth(item as unknown as ProductItem);
          if (health !== status) return false;
        }
      }
      if (scope === 'movements') {
        if (type !== 'all' && rec.type !== type) return false;
      }
      return true;
    });
  }, [response?.data, trimmedQuery, scope, category, status, type]);

  return {
    items,
    total: items.length,
    source: response?.meta.source ?? 'local_fallback',
    isLoading: (trimmedQuery !== '' && isDebouncing) || isLoading || isValidating,
    isDebouncing,
    debouncedQuery: trimmedQuery,
    error,
  };
}
