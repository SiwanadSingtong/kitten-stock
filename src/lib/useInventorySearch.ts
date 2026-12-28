'use client';

import { useMemo } from 'react';
import useSWR, { mutate } from 'swr';
import { useInventory } from '@/context/InventoryContext';
import {
  type InventorySearchRequestBody,
  type InventorySearchResponseBody,
  type InventorySearchScope,
  searchInventoryBackend,
} from '@/lib/inventorySearchApi';
import { useDebounce } from '@/lib/useDebounce';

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
  warehouse?: string;
  supplier?: string;
  type?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
  debounceMs?: number;
}

export function useInventorySearch<T>({
  scope,
  query,
  category = 'all',
  status = 'all',
  warehouse = 'all',
  supplier = 'all',
  type = 'all',
  fromDate = '',
  toDate = '',
  page = 1,
  limit = 25,
  debounceMs = 300,
}: UseInventorySearchOptions) {
  const { authUser, activeInventoryId, store, storeRevision } = useInventory();
  const { debouncedValue: debouncedQuery, isDebouncing } = useDebounce(query, debounceMs);
  const trimmedQuery = debouncedQuery.trim();

  const requestBody = useMemo<InventorySearchRequestBody>(
    () => ({
      inventoryId: activeInventoryId,
      scope,
      query: trimmedQuery,
      filters: {
        category,
        status,
        warehouse,
        supplier,
        type,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      },
      pagination: { page, limit },
      sort: { field: 'updatedAt', direction: 'desc' },
    }),
    [
      activeInventoryId,
      scope,
      trimmedQuery,
      category,
      status,
      warehouse,
      supplier,
      type,
      fromDate,
      toDate,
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
    category,
    status,
    warehouse,
    supplier,
    type,
    fromDate,
    toDate,
    page,
    limit,
    storeRevision,
  ] as const;

  const { data: response, isLoading, isValidating, error } = useSWR<InventorySearchResponseBody<T>>(
    activeInventoryId ? swrKey : null,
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

  const total = response?.meta.total ?? 0;
  const resolvedLimit = response?.meta.limit ?? limit;
  const totalPages =
    response?.meta.totalPages ?? Math.max(1, Math.ceil(total / Math.max(1, resolvedLimit)));
  const resolvedPage = response?.meta.page ?? page;

  return {
    items: response?.data || [],
    total,
    page: resolvedPage,
    limit: resolvedLimit,
    totalPages,
    hasData: Boolean(response),
    source: response?.meta.source ?? 'local_fallback',
    isLoading: (trimmedQuery !== '' && isDebouncing) || isLoading || isValidating,
    isDebouncing,
    debouncedQuery: trimmedQuery,
    error,
  };
}
