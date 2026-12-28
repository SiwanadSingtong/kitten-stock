import { getProductStockHealth } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { InventoryStoreData } from '@/types/inventory';

export const TABLE_PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
export const LARGE_DATASET_THRESHOLD = 100;

export function getDefaultPageSize(totalCount: number): number {
  return totalCount >= LARGE_DATASET_THRESHOLD ? 50 : 25;
}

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
    warehouse?: string;
    supplier?: string;
    type?: string;
    fromDate?: string;
    toDate?: string;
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
  totalPages: number;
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

const RPC_SUPPORTED_SCOPES = new Set<InventorySearchScope>([
  'products',
  'movements',
  'suppliers',
]);

function normalizeRpcRow(scope: InventorySearchScope, row: unknown): unknown {
  if (!row || typeof row !== 'object') return row;
  const r = row as Record<string, unknown>;

  if (scope === 'products') {
    return {
      ...r,
      barcode: r.barcode ? String(r.barcode) : undefined,
      categoryId: r.categoryId ? String(r.categoryId) : undefined,
      warehouseId: r.warehouseId ? String(r.warehouseId) : undefined,
      supplierId: r.supplierId ? String(r.supplierId) : undefined,
      unit: String(r.unit || 'ชิ้น'),
      costPrice: Number(r.costPrice ?? 0),
      sellingPrice: Number(r.sellingPrice ?? 0),
      stockQty: Number(r.stockQty ?? 0),
      previousStockQty:
        r.previousStockQty !== null && r.previousStockQty !== undefined
          ? Number(r.previousStockQty)
          : undefined,
      stockUpdatedAt: r.stockUpdatedAt ? String(r.stockUpdatedAt) : undefined,
      minStock: Number(r.minStock ?? 0),
      binLocation: r.binLocation ? String(r.binLocation) : undefined,
      imageUrl: r.imageUrl ? String(r.imageUrl) : undefined,
      status: r.status === 'archived' ? 'archived' : 'active',
      notes: r.notes ? String(r.notes) : undefined,
      updatedAt: String(r.updatedAt || ''),
    };
  }

  if (scope === 'movements') {
    return {
      ...r,
      warehouseId: r.warehouseId ? String(r.warehouseId) : undefined,
      toWarehouseId: r.toWarehouseId ? String(r.toWarehouseId) : undefined,
      quantityChange: Number(r.quantityChange ?? 0),
      beforeQty: Number(r.beforeQty ?? 0),
      afterQty: Number(r.afterQty ?? 0),
      unitCost:
        r.unitCost !== null && r.unitCost !== undefined ? Number(r.unitCost) : undefined,
      referenceNo: r.referenceNo ? String(r.referenceNo) : undefined,
      note: r.note ? String(r.note) : undefined,
      movementDate: String(r.movementDate || ''),
      createdBy: String(r.createdBy || 'user'),
      createdAt: String(r.createdAt || ''),
    };
  }

  if (scope === 'suppliers') {
    return {
      ...r,
      contactName: r.contactName ? String(r.contactName) : undefined,
      phone: r.phone ? String(r.phone) : undefined,
      lineId: r.lineId ? String(r.lineId) : undefined,
      email: r.email ? String(r.email) : undefined,
      leadTimeDays:
        r.leadTimeDays !== null && r.leadTimeDays !== undefined
          ? Number(r.leadTimeDays)
          : undefined,
      notes: r.notes ? String(r.notes) : undefined,
      updatedAt: String(r.updatedAt || ''),
    };
  }

  return row;
}

function runLocalInventorySearch<T>(
  body: InventorySearchRequestBody,
  store: InventoryStoreData
): InventorySearchResponseBody<T> {
  const q = body.query.trim().toLowerCase();
  const invId = body.inventoryId;
  const category = body.filters?.category || 'all';
  const status = body.filters?.status || 'all';
  const warehouse = body.filters?.warehouse || 'all';
  const supplier = body.filters?.supplier || 'all';
  const type = body.filters?.type || 'all';
  const fromDate = body.filters?.fromDate?.trim() || '';
  const toDate = body.filters?.toDate?.trim() || '';
  const page = Math.max(1, body.pagination?.page || 1);
  const limit = Math.min(100, Math.max(1, body.pagination?.limit || 25));

  let matched: unknown[] = [];

  if (body.scope === 'products') {
    const pwsByProductAndWh = new Map<string, number>();
    if (warehouse !== 'all') {
      for (const row of store.warehouseStocks || []) {
        if (row.inventoryId === invId && row.warehouseId === warehouse) {
          pwsByProductAndWh.set(row.productId, row.stockQty);
        }
      }
    }

    matched = store.products
      .filter((p) => {
        if (p.inventoryId !== invId) return false;
        if (category !== 'all' && p.categoryId !== category) return false;
        if (supplier === '__none' && p.supplierId) return false;
        if (supplier !== 'all' && supplier !== '__none' && p.supplierId !== supplier) return false;
        if (warehouse !== 'all') {
          const inWh = pwsByProductAndWh.has(p.id) || p.warehouseId === warehouse;
          if (!inWh) return false;
        }
        const effectiveStockQty =
          warehouse !== 'all' && pwsByProductAndWh.has(p.id)
            ? pwsByProductAndWh.get(p.id)!
            : p.stockQty;
        if (
          status !== 'all' &&
          getProductStockHealth({
            stockQty: effectiveStockQty,
            minStock: p.minStock,
            status: p.status,
          }) !== status
        ) {
          return false;
        }
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          (p.binLocation || '').toLowerCase().includes(q) ||
          (p.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  } else if (body.scope === 'movements') {
    const productMap = new Map(store.products.map((p) => [p.id, p]));
    matched = store.movements
      .filter((m) => {
        if (m.inventoryId !== invId) return false;
        if (type !== 'all' && m.type !== type) return false;
        if (fromDate && m.movementDate < fromDate) return false;
        if (toDate && m.movementDate > toDate) return false;
        if (!q) return true;
        const prod = productMap.get(m.productId);
        return (
          (prod?.name || '').toLowerCase().includes(q) ||
          (prod?.sku || '').toLowerCase().includes(q) ||
          (m.referenceNo || '').toLowerCase().includes(q) ||
          (m.note || '').toLowerCase().includes(q) ||
          m.createdBy.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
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
    matched = store.suppliers
      .filter((s) => {
        if (s.inventoryId !== invId) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          (s.contactName || '').toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          (s.lineId || '').toLowerCase().includes(q) ||
          (s.email || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
  }

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = total === 0 ? 1 : Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const paged = matched.slice(start, start + limit) as T[];

  return {
    ok: true,
    meta: {
      scope: body.scope,
      query: body.query,
      total,
      page: safePage,
      limit,
      totalPages,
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
  if (!isUuid || !RPC_SUPPORTED_SCOPES.has(body.scope)) {
    return runLocalInventorySearch<T>(body, localFallbackStore);
  }

  const safeLimit = Math.min(100, Math.max(1, body.pagination?.limit || 25));
  const safePage = Math.max(1, body.pagination?.page || 1);
  const rpcBody: InventorySearchRequestBody = {
    ...body,
    pagination: { page: safePage, limit: safeLimit },
  };

  try {
    const { data, error } = await supabase.rpc('search_inventory', {
      p_body: rpcBody,
    });
    if (error || !data || data.ok === false) {
      return runLocalInventorySearch<T>(rpcBody, localFallbackStore);
    }

    const raw = data as {
      ok: boolean;
      meta?: Partial<InventorySearchResponseMeta>;
      data?: unknown[];
    };
    const total = Number(raw.meta?.total ?? 0);
    const limit = Number(raw.meta?.limit ?? safeLimit);
    const totalPages =
      raw.meta?.totalPages !== undefined
        ? Math.max(1, Number(raw.meta.totalPages))
        : Math.max(1, Math.ceil(total / limit));
    const page = Number(raw.meta?.page ?? safePage);
    const rows = Array.isArray(raw.data)
      ? (raw.data.map((item) => normalizeRpcRow(body.scope, item)) as T[])
      : [];

    return {
      ok: true,
      meta: {
        scope: body.scope,
        query: body.query,
        total,
        page,
        limit,
        totalPages,
        source: 'supabase_rpc',
      },
      data: rows,
    };
  } catch {
    return runLocalInventorySearch<T>(rpcBody, localFallbackStore);
  }
}
