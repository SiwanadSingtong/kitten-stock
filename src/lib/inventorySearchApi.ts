import { getProductStockHealth } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { InventoryStoreData } from '@/types/inventory';

export type InventorySearchScope =
  | 'products'
  | 'movements'
  | 'categories'
  | 'warehouses'
  | 'suppliers';

export interface InventorySearchRequestBody {
  inventoryId: string;
  scope: InventorySearchScope;
  query: string;
  filters?: {
    category?: string;
    status?: string;
    type?: string;
  };
  pagination?: {
    page?: number;
    limit?: number;
  };
  sort?: {
    field?: string;
    direction?: 'asc' | 'desc';
  };
}

export interface InventorySearchResponseMeta {
  scope: InventorySearchScope;
  query: string;
  total: number;
  page: number;
  limit: number;
  source: 'supabase_rpc' | 'local_fallback';
}

export interface InventorySearchResponseBody<T> {
  ok: boolean;
  meta: InventorySearchResponseMeta;
  data: T[];
  error?: {
    code: string;
    message: string;
  };
}

function runLocalInventorySearch<T>(
  body: InventorySearchRequestBody,
  store: InventoryStoreData
): InventorySearchResponseBody<T> {
  const q = body.query.trim().toLowerCase();
  const invId = body.inventoryId;
  const category = body.filters?.category || 'all';
  const status = body.filters?.status || 'all';
  const type = body.filters?.type || 'all';
  const page = Math.max(1, body.pagination?.page || 1);
  const limit = Math.min(10000, Math.max(1, body.pagination?.limit || 100));

  let matched: unknown[] = [];

  if (body.scope === 'products') {
    matched = store.products.filter((p) => {
      if (p.inventoryId !== invId) return false;
      if (category !== 'all' && p.categoryId !== category) return false;
      if (status !== 'all' && getProductStockHealth(p) !== status) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.binLocation || '').toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
      );
    });
  } else if (body.scope === 'movements') {
    const productMap = new Map(store.products.map((p) => [p.id, p]));
    matched = store.movements.filter((m) => {
      if (m.inventoryId !== invId) return false;
      if (type !== 'all' && m.type !== type) return false;
      if (!q) return true;
      const prod = productMap.get(m.productId);
      return (
        (prod?.name || '').toLowerCase().includes(q) ||
        (prod?.sku || '').toLowerCase().includes(q) ||
        (m.referenceNo || '').toLowerCase().includes(q) ||
        (m.note || '').toLowerCase().includes(q) ||
        m.createdBy.toLowerCase().includes(q)
      );
    });
  } else if (body.scope === 'categories') {
    matched = store.categories.filter((c) => {
      if (c.inventoryId !== invId) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
      );
    });
  } else if (body.scope === 'warehouses') {
    matched = store.warehouses.filter((w) => {
      if (w.inventoryId !== invId) return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.code.toLowerCase().includes(q) ||
        (w.address || '').toLowerCase().includes(q)
      );
    });
  } else if (body.scope === 'suppliers') {
    matched = store.suppliers.filter((s) => {
      if (s.inventoryId !== invId) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.contactName || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.lineId || '').toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q)
      );
    });
  }

  const start = (page - 1) * limit;
  const paged = matched.slice(start, start + limit) as T[];

  return {
    ok: true,
    meta: {
      scope: body.scope,
      query: body.query,
      total: matched.length,
      page,
      limit,
      source: 'local_fallback',
    },
    data: paged,
  };
}

export async function searchInventoryBackend<T>(
  body: InventorySearchRequestBody,
  options: {
    useSupabaseRpc: boolean;
    localFallbackStore: InventoryStoreData;
  }
): Promise<InventorySearchResponseBody<T>> {
  const { useSupabaseRpc, localFallbackStore } = options;

  if (!useSupabaseRpc || !supabase || !body.inventoryId) {
    return runLocalInventorySearch<T>(body, localFallbackStore);
  }

  // Only invoke RPC when inventoryId is a valid UUID (Supabase-backed workspace)
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    body.inventoryId
  );
  if (!isUuid || body.scope !== 'products') {
    return runLocalInventorySearch<T>(body, localFallbackStore);
  }

  try {
    const { data, error } = await supabase.rpc('search_inventory', {
      p_body: body,
    });
    if (error || !data || data.ok === false) {
      return runLocalInventorySearch<T>(body, localFallbackStore);
    }
    const rpcResult = data as InventorySearchResponseBody<T>;
    const requestedLimit = body.pagination?.limit || 100;
    // The DB RPC caps responses at 100 rows; when the caller requests more rows
    // and the RPC truncates below total, serve the full synced local dataset so
    // large imported catalogs (1,000+ products) are never silently truncated.
    if (
      requestedLimit > 100 &&
      rpcResult.meta.total > rpcResult.data.length &&
      localFallbackStore.products.length > rpcResult.data.length
    ) {
      return runLocalInventorySearch<T>(body, localFallbackStore);
    }
    return rpcResult;
  } catch {
    return runLocalInventorySearch<T>(body, localFallbackStore);
  }
}
