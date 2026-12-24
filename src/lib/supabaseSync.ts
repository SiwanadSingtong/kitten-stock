import type { RealtimeChannel } from '@supabase/supabase-js';
import { createId } from '@/lib/format';
import { mapInvitationRow, mapInviteCodeRow } from '@/lib/inviteApi';
import { getDefaultPermissionsForRole } from '@/lib/permissions';
import { normalizeUsername, supabase } from '@/lib/supabase';
import type {
  CategoryColor,
  CategoryItem,
  InventoryMember,
  InventoryRole,
  InventoryStoreData,
  InventoryWorkspace,
  MovementType,
  PermissionMap,
  ProductItem,
  ProductStatus,
  ProductWarehouseStock,
  StockCountLine,
  StockCountRecord,
  StockMovement,
  SupplierItem,
  WarehouseLocation,
} from '@/types/inventory';

type DbRow = Record<string, unknown>;

function mapInventoryRow(r: DbRow): InventoryWorkspace {
  return {
    id: String(r.id),
    name: String(r.name),
    code: String(r.code),
    description: r.description ? String(r.description) : undefined,
    ownerId: String(r.owner_id),
    ownerUsername: String(r.owner_username),
    currency: String(r.currency || 'THB'),
    allowNegativeStock: Boolean(r.allow_negative_stock),
    defaultMinStock: Number(r.default_min_stock ?? 5),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapMemberRow(r: DbRow): InventoryMember {
  const role = (String(r.role) as InventoryRole) || 'viewer';
  const rawPerms = (r.permissions as Partial<PermissionMap> | null) || {};
  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id),
    userId: r.user_id ? String(r.user_id) : undefined,
    username: String(r.username),
    displayName: r.display_name ? String(r.display_name) : undefined,
    role,
    permissions: { ...getDefaultPermissionsForRole(role), ...rawPerms },
    status: r.status === 'invited' ? 'invited' : 'active',
    invitedBy: String(r.invited_by),
    joinedAt: String(r.joined_at),
  };
}

function mapCategoryRow(r: DbRow): CategoryItem {
  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id),
    name: String(r.name),
    code: String(r.code),
    color: (r.color ? String(r.color) : 'neutral') as CategoryColor,
    description: r.description ? String(r.description) : undefined,
    updatedAt: String(r.updated_at),
  };
}

function mapWarehouseRow(r: DbRow): WarehouseLocation {
  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id),
    name: String(r.name),
    code: String(r.code),
    address: r.address ? String(r.address) : undefined,
    isDefault: Boolean(r.is_default),
    updatedAt: String(r.updated_at),
  };
}

function mapSupplierRow(r: DbRow): SupplierItem {
  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id),
    name: String(r.name),
    contactName: r.contact_name ? String(r.contact_name) : undefined,
    phone: r.phone ? String(r.phone) : undefined,
    lineId: r.line_id ? String(r.line_id) : undefined,
    email: r.email ? String(r.email) : undefined,
    leadTimeDays: r.lead_time_days !== null && r.lead_time_days !== undefined ? Number(r.lead_time_days) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    updatedAt: String(r.updated_at),
  };
}

function mapProductRow(r: DbRow): ProductItem {
  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id),
    sku: String(r.sku),
    barcode: r.barcode ? String(r.barcode) : undefined,
    name: String(r.name),
    categoryId: r.category_id ? String(r.category_id) : undefined,
    warehouseId: r.warehouse_id ? String(r.warehouse_id) : undefined,
    supplierId: r.supplier_id ? String(r.supplier_id) : undefined,
    unit: String(r.unit || 'ชิ้น'),
    costPrice: Number(r.cost_price ?? 0),
    sellingPrice: Number(r.selling_price ?? 0),
    stockQty: Number(r.stock_qty ?? 0),
    previousStockQty:
      r.previous_stock_qty !== null && r.previous_stock_qty !== undefined
        ? Number(r.previous_stock_qty)
        : undefined,
    stockUpdatedAt: r.stock_updated_at ? String(r.stock_updated_at) : undefined,
    minStock: Number(r.min_stock ?? 5),
    binLocation: r.bin_location ? String(r.bin_location) : undefined,
    imageUrl: r.image_url ? String(r.image_url) : undefined,
    status: (r.status === 'archived' ? 'archived' : 'active') as ProductStatus,
    notes: r.notes ? String(r.notes) : undefined,
    updatedAt: String(r.updated_at),
  };
}

function mapProductWarehouseStockRow(r: DbRow): ProductWarehouseStock {
  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id),
    productId: String(r.product_id),
    warehouseId: String(r.warehouse_id),
    stockQty: Number(r.stock_qty ?? 0),
    previousStockQty:
      r.previous_stock_qty !== null && r.previous_stock_qty !== undefined
        ? Number(r.previous_stock_qty)
        : undefined,
    stockUpdatedAt: r.stock_updated_at ? String(r.stock_updated_at) : undefined,
    binLocation: r.bin_location ? String(r.bin_location) : undefined,
    updatedAt: String(r.updated_at),
  };
}

function mapMovementRow(r: DbRow): StockMovement {
  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id),
    productId: String(r.product_id),
    warehouseId: r.warehouse_id ? String(r.warehouse_id) : undefined,
    toWarehouseId: r.to_warehouse_id ? String(r.to_warehouse_id) : undefined,
    type: String(r.movement_type) as MovementType,
    quantityChange: Number(r.quantity_change ?? 0),
    beforeQty: Number(r.before_qty ?? 0),
    afterQty: Number(r.after_qty ?? 0),
    unitCost: r.unit_cost !== null && r.unit_cost !== undefined ? Number(r.unit_cost) : undefined,
    referenceNo: r.reference_no ? String(r.reference_no) : undefined,
    note: r.note ? String(r.note) : undefined,
    movementDate: String(r.movement_date),
    createdBy: String(r.created_by || 'user'),
    createdAt: String(r.created_at),
  };
}

function mapStockCountRow(r: DbRow): StockCountRecord {
  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id),
    warehouseId: r.warehouse_id ? String(r.warehouse_id) : undefined,
    countDate: String(r.count_date),
    note: r.note ? String(r.note) : undefined,
    items: Array.isArray(r.items) ? (r.items as StockCountLine[]) : [],
    totalVarianceUnits: Number(r.total_variance_units ?? 0),
    createdBy: String(r.created_by || 'user'),
    createdAt: String(r.created_at),
  };
}

export async function ensureUserProfile(userId: string, username: string): Promise<void> {
  if (!supabase) return;
  const cleaned = normalizeUsername(username);
  await supabase.from('profiles').upsert(
    {
      id: userId,
      username: cleaned,
      display_name: username,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
}

const SUPABASE_PAGE_SIZE = 1000;
const BULK_UPSERT_CHUNK_SIZE = 200;

async function fetchAllRowsForInventories(
  table: string,
  invIds: string[],
  orderBy?: { column: string; ascending: boolean }
): Promise<{ data: DbRow[]; error: { message: string } | null }> {
  if (!supabase || invIds.length === 0) return { data: [], error: null };
  const allRows: DbRow[] = [];
  let from = 0;

  while (true) {
    let query = supabase
      .from(table)
      .select('*')
      .in('inventory_id', invIds);
    if (orderBy) {
      query = query.order(orderBy.column, { ascending: orderBy.ascending });
    }
    const { data, error } = await query.range(from, from + SUPABASE_PAGE_SIZE - 1);
    if (error) return { data: allRows, error: { message: error.message } };
    const batch = (data || []) as DbRow[];
    allRows.push(...batch);
    if (batch.length < SUPABASE_PAGE_SIZE) break;
    from += SUPABASE_PAGE_SIZE;
  }

  return { data: allRows, error: null };
}

export async function fetchUserInventoryStore(
  userId: string,
  username: string
): Promise<{ ok: boolean; data?: InventoryStoreData; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };

  try {
    await ensureUserProfile(userId, username);

    const { data: invRows, error: invErr } = await supabase
      .from('inventories')
      .select('*')
      .order('created_at', { ascending: true });

    if (invErr) return { ok: false, error: invErr.message };

    let inventories = (invRows || []).map((r) => mapInventoryRow(r as DbRow));

    // Bootstrap first empty workspace in Supabase for brand-new users
    if (inventories.length === 0) {
      const now = new Date().toISOString();
      const newInvId = createId('inv');
      const { data: createdInv, error: createInvErr } = await supabase
        .from('inventories')
        .insert({
          id: newInvId,
          owner_id: userId,
          owner_username: username,
          name: 'คลังสินค้าหลัก',
          code: 'MAIN-01',
          description: 'คลังสินค้าเริ่มต้นสำหรับบัญชีของคุณ',
          currency: 'THB',
          allow_negative_stock: false,
          default_min_stock: 5,
          created_at: now,
          updated_at: now,
        })
        .select('*')
        .single();

      if (createInvErr) return { ok: false, error: createInvErr.message };

      const { error: createMemErr } = await supabase.from('inventory_members').insert({
        id: createId('mem'),
        inventory_id: newInvId,
        user_id: userId,
        username: normalizeUsername(username),
        display_name: username,
        role: 'owner',
        permissions: getDefaultPermissionsForRole('owner'),
        status: 'active',
        invited_by: username,
        joined_at: now,
      });

      if (createMemErr) return { ok: false, error: createMemErr.message };

      inventories = [mapInventoryRow(createdInv as DbRow)];
    }

    const invIds = inventories.map((i) => i.id);

    const [membersRes, invitationsRes, inviteCodesRes, catsRes, whsRes, supsRes, prodsRes, pwsRes, movsRes, countsRes] = await Promise.all([
      supabase.from('inventory_members').select('*').in('inventory_id', invIds),
      supabase.from('inventory_invitations').select('*').in('inventory_id', invIds).eq('status', 'pending').order('created_at', { ascending: false }),
      supabase.from('inventory_invite_codes').select('*').in('inventory_id', invIds).order('created_at', { ascending: false }),
      supabase.from('categories').select('*').in('inventory_id', invIds),
      supabase.from('warehouses').select('*').in('inventory_id', invIds),
      fetchAllRowsForInventories('suppliers', invIds),
      fetchAllRowsForInventories('products', invIds, { column: 'updated_at', ascending: false }),
      fetchAllRowsForInventories('product_warehouse_stocks', invIds),
      fetchAllRowsForInventories('stock_movements', invIds, { column: 'created_at', ascending: false }),
      supabase.from('stock_counts').select('*').in('inventory_id', invIds).order('created_at', { ascending: false }),
    ]);

    const firstErr =
      membersRes.error ||
      catsRes.error ||
      whsRes.error ||
      supsRes.error ||
      prodsRes.error ||
      pwsRes.error ||
      movsRes.error ||
      countsRes.error;

    if (firstErr) return { ok: false, error: firstErr.message };

    const mappedMembers = (membersRes.data || []).map((r) => mapMemberRow(r as DbRow));
    for (const inv of inventories) {
      if (inv.ownerId === userId) {
        const hasOwnerRow = mappedMembers.some(
          (m) => m.inventoryId === inv.id && (m.userId === userId || normalizeUsername(m.username) === normalizeUsername(username))
        );
        if (!hasOwnerRow) {
          const now = new Date().toISOString();
          const ownerMember: InventoryMember = {
            id: createId('mem'),
            inventoryId: inv.id,
            userId,
            username: normalizeUsername(username),
            displayName: username,
            role: 'owner',
            permissions: getDefaultPermissionsForRole('owner'),
            status: 'active',
            invitedBy: username,
            joinedAt: now,
          };
          const { error: healErr } = await supabase.from('inventory_members').insert({
            id: ownerMember.id,
            inventory_id: ownerMember.inventoryId,
            user_id: ownerMember.userId,
            username: ownerMember.username,
            display_name: ownerMember.displayName,
            role: ownerMember.role,
            permissions: ownerMember.permissions,
            status: ownerMember.status,
            invited_by: ownerMember.invitedBy,
            joined_at: ownerMember.joinedAt,
          });
          if (!healErr) {
            mappedMembers.push(ownerMember);
          }
        }
      }
    }

    return {
      ok: true,
      data: {
        inventories,
        members: mappedMembers,
        invitations: (invitationsRes.data || []).map((r) => mapInvitationRow(r as DbRow)),
        inviteCodes: (inviteCodesRes.data || []).map((r) => mapInviteCodeRow(r as DbRow)),
        categories: (catsRes.data || []).map((r) => mapCategoryRow(r as DbRow)),
        warehouses: (whsRes.data || []).map((r) => mapWarehouseRow(r as DbRow)),
        suppliers: (supsRes.data || []).map((r) => mapSupplierRow(r as DbRow)),
        products: (prodsRes.data || []).map((r) => mapProductRow(r as DbRow)),
        warehouseStocks: (pwsRes.data || []).map((r) => mapProductWarehouseStockRow(r as DbRow)),
        movements: (movsRes.data || []).map((r) => mapMovementRow(r as DbRow)),
        stockCounts: (countsRes.data || []).map((r) => mapStockCountRow(r as DbRow)),
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Supabase sync error' };
  }
}

export async function createInventoryInDb(
  inv: InventoryWorkspace,
  ownerMember: InventoryMember
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };

  const { error: invErr } = await supabase.from('inventories').insert({
    id: inv.id,
    owner_id: inv.ownerId,
    owner_username: inv.ownerUsername,
    name: inv.name,
    code: inv.code,
    description: inv.description ?? null,
    currency: inv.currency,
    allow_negative_stock: inv.allowNegativeStock,
    default_min_stock: inv.defaultMinStock,
    created_at: inv.createdAt,
    updated_at: inv.updatedAt,
  });
  if (invErr) return { ok: false, error: invErr.message };

  const { error: memErr } = await supabase.from('inventory_members').insert({
    id: ownerMember.id,
    inventory_id: ownerMember.inventoryId,
    user_id: ownerMember.userId ?? null,
    username: normalizeUsername(ownerMember.username),
    display_name: ownerMember.displayName ?? null,
    role: ownerMember.role,
    permissions: ownerMember.permissions,
    status: ownerMember.status,
    invited_by: ownerMember.invitedBy,
    joined_at: ownerMember.joinedAt,
  });
  if (memErr) return { ok: false, error: memErr.message };
  return { ok: true };
}

export async function updateInventoryInDb(
  inventoryId: string,
  patch: Partial<Pick<InventoryWorkspace, 'name' | 'code' | 'description' | 'currency' | 'allowNegativeStock' | 'defaultMinStock'>>
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.code !== undefined) payload.code = patch.code;
  if (patch.description !== undefined) payload.description = patch.description ?? null;
  if (patch.currency !== undefined) payload.currency = patch.currency;
  if (patch.allowNegativeStock !== undefined) payload.allow_negative_stock = patch.allowNegativeStock;
  if (patch.defaultMinStock !== undefined) payload.default_min_stock = patch.defaultMinStock;

  const { error } = await supabase.from('inventories').update(payload).eq('id', inventoryId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteInventoryInDb(inventoryId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('inventories').delete().eq('id', inventoryId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function upsertMemberInDb(member: InventoryMember): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  let resolvedUserId = member.userId ?? null;
  if (!resolvedUserId) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', normalizeUsername(member.username))
      .maybeSingle();
    if (profile?.id) resolvedUserId = String(profile.id);
  }

  const { error } = await supabase.from('inventory_members').upsert(
    {
      id: member.id,
      inventory_id: member.inventoryId,
      user_id: resolvedUserId,
      username: normalizeUsername(member.username),
      display_name: member.displayName ?? null,
      role: member.role,
      permissions: member.permissions,
      status: resolvedUserId ? 'active' : member.status,
      invited_by: member.invitedBy,
      joined_at: member.joinedAt,
    },
    { onConflict: 'id' }
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteMemberInDb(memberId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('inventory_members').delete().eq('id', memberId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function upsertCategoryInDb(cat: CategoryItem): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('categories').upsert({
    id: cat.id,
    inventory_id: cat.inventoryId,
    name: cat.name,
    code: cat.code,
    color: cat.color,
    description: cat.description ?? null,
    updated_at: cat.updatedAt,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteCategoryInDb(categoryId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('categories').delete().eq('id', categoryId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function upsertWarehouseInDb(wh: WarehouseLocation): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('warehouses').upsert({
    id: wh.id,
    inventory_id: wh.inventoryId,
    name: wh.name,
    code: wh.code,
    address: wh.address ?? null,
    is_default: Boolean(wh.isDefault),
    updated_at: wh.updatedAt,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteWarehouseInDb(warehouseId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('warehouses').delete().eq('id', warehouseId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function upsertSupplierInDb(sup: SupplierItem): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('suppliers').upsert({
    id: sup.id,
    inventory_id: sup.inventoryId,
    name: sup.name,
    contact_name: sup.contactName ?? null,
    phone: sup.phone ?? null,
    line_id: sup.lineId ?? null,
    email: sup.email ?? null,
    lead_time_days: sup.leadTimeDays ?? null,
    notes: sup.notes ?? null,
    updated_at: sup.updatedAt,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteSupplierInDb(supplierId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('suppliers').delete().eq('id', supplierId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

function isMissingStockHistoryColumnError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('previous_stock_qty') || lower.includes('stock_updated_at');
}

function toProductDbPayload(product: ProductItem, includeStockHistory = true): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: product.id,
    inventory_id: product.inventoryId,
    sku: product.sku,
    barcode: product.barcode ?? null,
    name: product.name,
    category_id: product.categoryId || null,
    warehouse_id: product.warehouseId || null,
    supplier_id: product.supplierId || null,
    unit: product.unit,
    cost_price: product.costPrice,
    selling_price: product.sellingPrice,
    stock_qty: product.stockQty,
    min_stock: product.minStock,
    bin_location: product.binLocation ?? null,
    image_url: product.imageUrl ?? null,
    status: product.status,
    notes: product.notes ?? null,
    updated_at: product.updatedAt,
  };
  if (includeStockHistory) {
    payload.previous_stock_qty = product.previousStockQty ?? null;
    payload.stock_updated_at = product.stockUpdatedAt ?? null;
  }
  return payload;
}

export async function upsertProductInDb(product: ProductItem): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('products').upsert(toProductDbPayload(product, true));
  if (error && isMissingStockHistoryColumnError(error.message)) {
    const retry = await supabase.from('products').upsert(toProductDbPayload(product, false));
    return retry.error ? { ok: false, error: retry.error.message } : { ok: true };
  }
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function bulkUpsertSuppliersInDb(
  suppliers: SupplierItem[],
  onProgress?: (done: number, total: number) => void
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const total = suppliers.length;
  if (total === 0) return { ok: true };

  for (let i = 0; i < total; i += BULK_UPSERT_CHUNK_SIZE) {
    const chunk = suppliers.slice(i, i + BULK_UPSERT_CHUNK_SIZE).map((sup) => ({
      id: sup.id,
      inventory_id: sup.inventoryId,
      name: sup.name,
      contact_name: sup.contactName ?? null,
      phone: sup.phone ?? null,
      line_id: sup.lineId ?? null,
      email: sup.email ?? null,
      lead_time_days: sup.leadTimeDays ?? null,
      notes: sup.notes ?? null,
      updated_at: sup.updatedAt,
    }));
    const { error } = await supabase.from('suppliers').upsert(chunk, { onConflict: 'id' });
    if (error) return { ok: false, error: error.message };
    onProgress?.(Math.min(i + chunk.length, total), total);
  }
  return { ok: true };
}

export async function bulkUpsertWarehousesInDb(
  warehouses: WarehouseLocation[],
  onProgress?: (done: number, total: number) => void
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const total = warehouses.length;
  if (total === 0) return { ok: true };

  for (let i = 0; i < total; i += BULK_UPSERT_CHUNK_SIZE) {
    const chunk = warehouses.slice(i, i + BULK_UPSERT_CHUNK_SIZE).map((wh) => ({
      id: wh.id,
      inventory_id: wh.inventoryId,
      name: wh.name,
      code: wh.code,
      address: wh.address ?? null,
      is_default: Boolean(wh.isDefault),
      updated_at: wh.updatedAt,
    }));
    const { error } = await supabase.from('warehouses').upsert(chunk, { onConflict: 'id' });
    if (error) return { ok: false, error: error.message };
    onProgress?.(Math.min(i + chunk.length, total), total);
  }
  return { ok: true };
}

export async function bulkUpsertProductsInDb(
  products: ProductItem[],
  onProgress?: (done: number, total: number) => void
): Promise<{ ok: boolean; error?: string; schemaOutdated?: boolean }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const total = products.length;
  if (total === 0) return { ok: true };
  let includeStockHistory = true;
  let schemaOutdated = false;

  for (let i = 0; i < total; i += BULK_UPSERT_CHUNK_SIZE) {
    const slice = products.slice(i, i + BULK_UPSERT_CHUNK_SIZE);
    let { error } = await supabase
      .from('products')
      .upsert(slice.map((p) => toProductDbPayload(p, includeStockHistory)), { onConflict: 'id' });
    if (error && includeStockHistory && isMissingStockHistoryColumnError(error.message)) {
      includeStockHistory = false;
      schemaOutdated = true;
      const retry = await supabase
        .from('products')
        .upsert(slice.map((p) => toProductDbPayload(p, false)), { onConflict: 'id' });
      error = retry.error;
    }
    if (error) return { ok: false, error: error.message };
    onProgress?.(Math.min(i + slice.length, total), total);
  }
  return { ok: true, schemaOutdated };
}

function toWarehouseStockDbPayload(
  row: ProductWarehouseStock,
  includeStockHistory = true
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: row.id,
    inventory_id: row.inventoryId,
    product_id: row.productId,
    warehouse_id: row.warehouseId,
    stock_qty: row.stockQty,
    bin_location: row.binLocation ?? null,
    updated_at: row.updatedAt,
  };
  if (includeStockHistory) {
    payload.previous_stock_qty = row.previousStockQty ?? null;
    payload.stock_updated_at = row.stockUpdatedAt ?? null;
  }
  return payload;
}

export async function bulkUpsertWarehouseStocksInDb(
  rows: ProductWarehouseStock[],
  onProgress?: (done: number, total: number) => void
): Promise<{ ok: boolean; error?: string; schemaOutdated?: boolean }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const total = rows.length;
  if (total === 0) return { ok: true };
  let includeStockHistory = true;
  let schemaOutdated = false;

  for (let i = 0; i < total; i += BULK_UPSERT_CHUNK_SIZE) {
    const slice = rows.slice(i, i + BULK_UPSERT_CHUNK_SIZE);
    let { error } = await supabase
      .from('product_warehouse_stocks')
      .upsert(slice.map((r) => toWarehouseStockDbPayload(r, includeStockHistory)), {
        onConflict: 'product_id,warehouse_id',
      });
    if (error && includeStockHistory && isMissingStockHistoryColumnError(error.message)) {
      includeStockHistory = false;
      schemaOutdated = true;
      const retry = await supabase
        .from('product_warehouse_stocks')
        .upsert(slice.map((r) => toWarehouseStockDbPayload(r, false)), {
          onConflict: 'product_id,warehouse_id',
        });
      error = retry.error;
    }
    if (error) return { ok: false, error: error.message };
    onProgress?.(Math.min(i + slice.length, total), total);
  }
  return { ok: true, schemaOutdated };
}

export async function bulkInsertStockMovementsInDb(
  movements: StockMovement[]
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const total = movements.length;
  if (total === 0) return { ok: true };

  for (let i = 0; i < total; i += BULK_UPSERT_CHUNK_SIZE) {
    const chunk = movements.slice(i, i + BULK_UPSERT_CHUNK_SIZE).map((mov) => ({
      id: mov.id,
      inventory_id: mov.inventoryId,
      product_id: mov.productId,
      warehouse_id: mov.warehouseId || null,
      to_warehouse_id: mov.toWarehouseId || null,
      movement_type: mov.type,
      quantity_change: mov.quantityChange,
      before_qty: mov.beforeQty,
      after_qty: mov.afterQty,
      unit_cost: mov.unitCost ?? null,
      reference_no: mov.referenceNo ?? null,
      note: mov.note ?? null,
      movement_date: mov.movementDate,
      created_by: mov.createdBy,
      created_at: mov.createdAt,
    }));
    const { error } = await supabase.from('stock_movements').insert(chunk);
    if (error) return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function deleteProductInDb(productId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { error } = await supabase.from('products').delete().eq('id', productId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function bulkDeleteProductsInDb(
  productIds: string[]
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const total = productIds.length;
  if (total === 0) return { ok: true };

  for (let i = 0; i < total; i += BULK_UPSERT_CHUNK_SIZE) {
    const chunk = productIds.slice(i, i + BULK_UPSERT_CHUNK_SIZE);
    const { error } = await supabase.from('products').delete().in('id', chunk);
    if (error) return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function recordStockMovementInDb(
  mov: StockMovement
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };
  const { data, error } = await supabase.rpc('record_stock_movement', {
    p_body: {
      inventoryId: mov.inventoryId,
      productId: mov.productId,
      warehouseId: mov.warehouseId ?? '',
      toWarehouseId: mov.toWarehouseId ?? '',
      type: mov.type,
      quantityChange: mov.quantityChange,
      unitCost: mov.unitCost ?? null,
      referenceNo: mov.referenceNo ?? null,
      note: mov.note ?? null,
      movementDate: mov.movementDate,
      createdBy: mov.createdBy,
    },
  });
  if (error) return { ok: false, error: error.message };
  if (data && typeof data === 'object' && 'ok' in data && data.ok === false) {
    return { ok: false, error: String((data as { error?: string }).error || 'RPC failed') };
  }
  return { ok: true };
}

export async function commitStockCountInDb(
  record: StockCountRecord,
  adjustmentMovements: StockMovement[]
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Supabase is not configured' };

  const { error: countErr } = await supabase.from('stock_counts').insert({
    id: record.id,
    inventory_id: record.inventoryId,
    warehouse_id: record.warehouseId || null,
    count_date: record.countDate,
    note: record.note ?? null,
    items: record.items,
    total_variance_units: record.totalVarianceUnits,
    created_by: record.createdBy,
    created_at: record.createdAt,
  });
  if (countErr) return { ok: false, error: countErr.message };

  for (const mov of adjustmentMovements) {
    const res = await recordStockMovementInDb(mov);
    if (!res.ok) return res;
  }
  return { ok: true };
}

export function subscribeToInventoryRealtime(
  inventoryId: string,
  onRemoteChange: () => void
): () => void {
  if (!supabase || !inventoryId) return () => {};

  const client = supabase;
  let debounceTimer: number | null = null;
  const triggerRefresh = () => {
    if (debounceTimer) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      onRemoteChange();
    }, 280);
  };

  const tables = [
    'products',
    'product_warehouse_stocks',
    'stock_movements',
    'categories',
    'warehouses',
    'suppliers',
    'stock_counts',
    'inventory_members',
    'inventory_invitations',
    'inventory_invite_codes',
    'inventory_invite_redemptions',
  ];

  let channel: RealtimeChannel = client.channel(`ks-inv-${inventoryId}`);
  for (const table of tables) {
    channel = channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table,
        filter: `inventory_id=eq.${inventoryId}`,
      },
      triggerRefresh
    );
  }

  channel = channel.on(
    'postgres_changes',
    {
      event: '*',
      schema: 'public',
      table: 'inventories',
      filter: `id=eq.${inventoryId}`,
    },
    triggerRefresh
  );

  channel.subscribe();

  return () => {
    if (debounceTimer) window.clearTimeout(debounceTimer);
    void client.removeChannel(channel);
  };
}

export function subscribeToMyInvitationsRealtime(
  userId: string,
  onInviteEvent: (eventType: 'INSERT' | 'UPDATE' | 'DELETE') => void
): () => void {
  if (!supabase || !userId) return () => {};

  const client = supabase;
  const channel = client
    .channel(`ks-my-invites-${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'inventory_invitations',
        filter: `invitee_user_id=eq.${userId}`,
      },
      (payload) => {
        onInviteEvent(payload.eventType);
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
