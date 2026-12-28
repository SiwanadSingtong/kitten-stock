'use client';

import type { User } from '@supabase/supabase-js';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  InventoryContext,
  type AuthActionResult,
  type InventoryContextValue,
  type ToastVariant,
} from '@/context/InventoryContext';
import {
  createEmptyInventoryStore,
  createFreshMemberStore,
  createSampleInventoryStore,
} from '@/data/sampleInventory';
import { createId, getTodayDateString } from '@/lib/format';
import { getDefaultPermissionsForRole } from '@/lib/permissions';
import {
  extractDisplayUsername,
  isSupabaseConfigured,
  normalizeUsername,
  supabase,
  translateAuthError,
  usernameToSupabaseEmail,
} from '@/lib/supabase';
import {
  createInviteCodeRpc,
  fetchInviteCodeRedemptions,
  inviteMemberByUsernameRpc,
  listMyPendingInvitationsRpc,
  previewInviteCodeRpc,
  redeemInviteCodeRpc,
  respondInvitationRpc,
  reviewJoinRequestRpc,
  revokeInvitationRpc,
  revokeInviteCodeRpc,
  searchInvitableUsersRpc,
  updateInviteCodeRpc,
  updateMemberPermissionsRpc,
} from '@/lib/inviteApi';
import { getInviteCodeStatus } from '@/lib/inviteCode';
import {
  bulkDeleteProductsInDb,
  bulkInsertStockMovementsInDb,
  bulkUpsertProductsInDb,
  bulkUpsertSuppliersInDb,
  bulkUpsertWarehousesInDb,
  bulkUpsertWarehouseStocksInDb,
  commitStockCountInDb,
  createInventoryInDb,
  deleteCategoryInDb,
  deleteInventoryInDb,
  deleteMemberInDb,
  deleteProductInDb,
  deleteSupplierInDb,
  deleteWarehouseInDb,
  fetchUserInventoryStore,
  recordStockMovementInDb,
  subscribeToInventoryRealtime,
  subscribeToMyInvitationsRealtime,
  updateInventoryInDb,
  upsertCategoryInDb,
  upsertProductInDb,
  upsertSupplierInDb,
  upsertWarehouseInDb,
} from '@/lib/supabaseSync';
import { invalidateInventorySearchCache } from '@/lib/useInventorySearch';
import type {
  AuthUserInfo,
  InventoryInvitation,
  InventoryMember,
  InventoryStoreData,
  InventoryWorkspace,
  ProductItem,
  ProductWarehouseStock,
  StockMovement,
  SupplierItem,
  SyncStatus,
  WarehouseLocation,
} from '@/types/inventory';

const USER_STORAGE_PREFIX = 'kitten_stock_store_user_';
const ACTIVE_INV_KEY = 'kitten_stock_active_inv_v1';
const THEME_KEY = 'kitten_stock_theme_v1';
const GUEST_MODE_KEY = 'kitten_stock_guest_mode_v1';

function getStorageKeyForUser(userId: string): string {
  return `${USER_STORAGE_PREFIX}${userId}`;
}

function mapSupabaseUser(user: User): AuthUserInfo {
  return {
    id: user.id,
    username: extractDisplayUsername(user.email, user.user_metadata),
    email: user.email,
  };
}

function normalizeStoreData(parsed: InventoryStoreData): InventoryStoreData {
  const withInviteArrays: InventoryStoreData = {
    ...parsed,
    invitations: Array.isArray(parsed.invitations) ? parsed.invitations : [],
    inviteCodes: Array.isArray(parsed.inviteCodes) ? parsed.inviteCodes : [],
  };
  if (Array.isArray(withInviteArrays.warehouseStocks)) return withInviteArrays;
  const derived: ProductWarehouseStock[] = (withInviteArrays.products || [])
    .filter((p) => Boolean(p.warehouseId))
    .map((p) => ({
      id: createId('pws'),
      inventoryId: p.inventoryId,
      productId: p.id,
      warehouseId: p.warehouseId!,
      stockQty: p.stockQty,
      binLocation: p.binLocation,
      updatedAt: p.updatedAt,
    }));
  return { ...withInviteArrays, warehouseStocks: derived };
}

function upsertWarehouseStockRow(
  list: ProductWarehouseStock[],
  entry: {
    inventoryId: string;
    productId: string;
    warehouseId: string;
    stockQty: number;
    previousStockQty?: number;
    stockUpdatedAt?: string;
    binLocation?: string;
    updatedAt: string;
  }
): ProductWarehouseStock[] {
  const idx = list.findIndex(
    (row) => row.productId === entry.productId && row.warehouseId === entry.warehouseId
  );
  if (idx >= 0) {
    return list.map((row, i) =>
      i === idx
        ? {
            ...row,
            stockQty: entry.stockQty,
            previousStockQty:
              entry.previousStockQty !== undefined ? entry.previousStockQty : row.previousStockQty,
            stockUpdatedAt:
              entry.stockUpdatedAt !== undefined ? entry.stockUpdatedAt : row.stockUpdatedAt,
            binLocation: entry.binLocation ?? row.binLocation,
            updatedAt: entry.updatedAt,
          }
        : row
    );
  }
  return [
    ...list,
    {
      id: createId('pws'),
      inventoryId: entry.inventoryId,
      productId: entry.productId,
      warehouseId: entry.warehouseId,
      stockQty: entry.stockQty,
      previousStockQty: entry.previousStockQty,
      stockUpdatedAt: entry.stockUpdatedAt,
      binLocation: entry.binLocation,
      updatedAt: entry.updatedAt,
    },
  ];
}

function loadCachedUserStore(user: AuthUserInfo): InventoryStoreData {
  if (typeof window === 'undefined') return createEmptyInventoryStore();
  const key = getStorageKeyForUser(user.id);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return createFreshMemberStore(user.id, user.username);
    const parsed = JSON.parse(raw) as InventoryStoreData;
    if (!parsed || !Array.isArray(parsed.inventories) || parsed.inventories.length === 0) {
      return createFreshMemberStore(user.id, user.username);
    }
    return normalizeStoreData(parsed);
  } catch {
    return createFreshMemberStore(user.id, user.username);
  }
}

export const InventoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [isInitialized, setIsInitialized] = useState(false);
  const [store, setStore] = useState<InventoryStoreData>(() => createEmptyInventoryStore());
  const [storeRevision, setStoreRevision] = useState(0);
  const [activeInventoryId, setActiveInventoryId] = useState<string>('');
  const [inventorySwitcherOpen, setInventorySwitcherOpen] = useState(false);

  const [authUser, setAuthUser] = useState<AuthUserInfo | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [localGuestMode, setLocalGuestMode] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [myPendingInvitations, setMyPendingInvitations] = useState<InventoryInvitation[]>([]);
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(null);

  const showToast = useCallback((message: string, variant: ToastVariant = 'success') => {
    if (variant === 'error') {
      toast.error(message);
    } else if (variant === 'warning') {
      toast.warning(message);
    } else if (variant === 'info') {
      toast.info(message);
    } else {
      toast.success(message);
    }
  }, []);

  // Hydrate client state cleanly after mount
  useEffect(() => {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'dark' || savedTheme === 'light') {
      setTheme(savedTheme);
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      setTheme('dark');
    }

    // Local Demo always starts fresh on page load (ephemeral in-memory cache only)
    const demoStore = createSampleInventoryStore();
    setStore(demoStore);
    setActiveInventoryId(demoStore.inventories[0]?.id || '');

    const savedGuest = localStorage.getItem(GUEST_MODE_KEY) === '1';
    if (!isSupabaseConfigured || savedGuest) {
      setLocalGuestMode(true);
    }
    setIsInitialized(true);
  }, []);

  // Apply dark mode class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (isInitialized) {
      localStorage.setItem(THEME_KEY, theme);
    }
  }, [theme, isInitialized]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const syncFromSupabase = useCallback(
    async (user: AuthUserInfo) => {
      if (!supabase) return;
      setSyncStatus('syncing');
      const res = await fetchUserInventoryStore(user.id, user.username);
      if (!res.ok || !res.data) {
        setSyncStatus('error');
        showToast(`ซิงก์ข้อมูลจาก Supabase ไม่สำเร็จ: ${res.error || 'เกิดข้อผิดพลาด'}`, 'error');
        return;
      }
      const remoteStore = res.data;
      setStore(remoteStore);
      try {
        localStorage.setItem(getStorageKeyForUser(user.id), JSON.stringify(remoteStore));
      } catch {
        // ignore storage quota errors
      }
      setActiveInventoryId((prevId) => {
        const savedInvId = localStorage.getItem(ACTIVE_INV_KEY);
        const preferred = remoteStore.inventories.find((i) => i.id === (prevId || savedInvId));
        return preferred ? preferred.id : remoteStore.inventories[0]?.id || '';
      });
      setStoreRevision((r) => r + 1);
      void invalidateInventorySearchCache();
      setSyncStatus('synced');
    },
    [showToast]
  );

  const refreshMyPendingInvitations = useCallback(async () => {
    if (!authUser || !supabase) {
      setMyPendingInvitations([]);
      return;
    }
    const res = await listMyPendingInvitationsRpc();
    if (res.ok && res.data) {
      setMyPendingInvitations(res.data);
    }
  }, [authUser]);

  const applyUserSession = useCallback(
    (user: AuthUserInfo | null) => {
      if (!user) {
        const demoStore = createSampleInventoryStore();
        setStore(demoStore);
        setMyPendingInvitations([]);
        setActiveInventoryId(demoStore.inventories[0]?.id || '');
        setSyncStatus('local');
        setStoreRevision((r) => r + 1);
        void invalidateInventorySearchCache();
        return;
      }
      // Instant warm cache while fetching live Supabase data
      const cached = loadCachedUserStore(user);
      setStore(cached);
      const savedInvId = localStorage.getItem(ACTIVE_INV_KEY);
      const validInv = cached.inventories.find((i) => i.id === savedInvId);
      setActiveInventoryId(validInv ? validInv.id : cached.inventories[0]?.id || '');
      setStoreRevision((r) => r + 1);
      void syncFromSupabase(user);
      void listMyPendingInvitationsRpc().then((res) => {
        if (res.ok && res.data) setMyPendingInvitations(res.data);
      });
    },
    [syncFromSupabase]
  );

  // Supabase Auth Listener
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session?.user) {
        const mapped = mapSupabaseUser(data.session.user);
        setAuthUser(mapped);
        applyUserSession(mapped);
      }
      setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') return;
      if (session?.user) {
        const mapped = mapSupabaseUser(session.user);
        setAuthUser(mapped);
        applyUserSession(mapped);
      } else {
        setAuthUser(null);
        applyUserSession(null);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [applyUserSession]);

  const activeStorageKey = authUser ? getStorageKeyForUser(authUser.id) : null;

  const commitStore = useCallback(
    (updater: (prev: InventoryStoreData) => InventoryStoreData) => {
      setStore((prev) => {
        const next = updater(prev);
        // Only persist to localStorage for authenticated users (warm cache).
        // Local Demo stays ephemeral in memory so refresh resets back to default demo data.
        if (activeStorageKey) {
          try {
            localStorage.setItem(activeStorageKey, JSON.stringify(next));
          } catch {
            // ignore storage quota errors
          }
        }
        return next;
      });
      setStoreRevision((r) => r + 1);
      void invalidateInventorySearchCache();
    },
    [activeStorageKey]
  );

  const runRemoteMutation = useCallback(
    (fn: () => Promise<{ ok: boolean; error?: string }>, successMessage?: string) => {
      if (!authUser || !supabase) {
        if (successMessage) showToast(successMessage, 'success');
        return;
      }
      setSyncStatus('syncing');
      void fn().then((res) => {
        if (!res.ok) {
          setSyncStatus('error');
          showToast(`ซิงก์ข้อมูลไม่สำเร็จ: ${res.error || 'เกิดข้อผิดพลาด'}`, 'error');
          void syncFromSupabase(authUser);
          return;
        }
        setSyncStatus('synced');
        if (successMessage) showToast(successMessage, 'success');
      });
    },
    [authUser, showToast, syncFromSupabase]
  );

  const currentUserId = authUser?.id || 'local-owner';
  const currentUsername = authUser?.username || 'kitten_owner';

  const inventories = store.inventories;

  const activeInventory = useMemo<InventoryWorkspace | null>(() => {
    return inventories.find((i) => i.id === activeInventoryId) || inventories[0] || null;
  }, [inventories, activeInventoryId]);

  const effectiveInventoryId = activeInventory?.id || '';

  // Subscribe to Supabase Realtime changes for the active inventory
  useEffect(() => {
    if (!authUser || !supabase || !effectiveInventoryId) return;
    return subscribeToInventoryRealtime(effectiveInventoryId, () => {
      void syncFromSupabase(authUser);
    });
  }, [authUser, effectiveInventoryId, syncFromSupabase]);

  // Subscribe to Realtime incoming direct invitations for current user
  useEffect(() => {
    if (!authUser || !supabase) return;
    return subscribeToMyInvitationsRealtime(authUser.id, (eventType) => {
      void refreshMyPendingInvitations();
      if (eventType === 'INSERT') {
        showToast('คุณได้รับคำเชิญเข้าคลังสินค้าใหม่', 'info');
      }
    });
  }, [authUser, refreshMyPendingInvitations, showToast]);

  const selectInventory = useCallback(
    (inventoryId: string) => {
      const target = store.inventories.find((i) => i.id === inventoryId);
      if (!target) return;
      setActiveInventoryId(target.id);
      localStorage.setItem(ACTIVE_INV_KEY, target.id);
      setInventorySwitcherOpen(false);
      void invalidateInventorySearchCache();
      showToast(`สลับไปยังคลัง "${target.name}" แล้ว`);
    },
    [store.inventories, showToast]
  );

  const activeMembers = useMemo(
    () => store.members.filter((m) => m.inventoryId === effectiveInventoryId),
    [store.members, effectiveInventoryId]
  );

  const canUseInvites = Boolean(authUser && supabase && !localGuestMode);

  const activeInvitations = useMemo(
    () =>
      (store.invitations || [])
        .filter((inv) => {
          if (inv.inventoryId !== effectiveInventoryId || inv.status !== 'pending') return false;
          if (inv.expiresAt && new Date(inv.expiresAt).getTime() <= Date.now()) return false;
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [store.invitations, effectiveInventoryId]
  );

  const activeInviteCodes = useMemo(() => {
    const list = (store.inviteCodes || [])
      .filter((c) => c.inventoryId === effectiveInventoryId)
      .map((c) => ({
        ...c,
        status: getInviteCodeStatus({
          revokedAt: c.revokedAt,
          expiresAt: c.expiresAt,
          maxUses: c.maxUses,
          useCount: c.useCount,
        }),
      }));
    return list.sort((a, b) => {
      const aActive = a.status === 'active' ? 0 : 1;
      const bActive = b.status === 'active' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [store.inviteCodes, effectiveInventoryId]);

  const currentMembership = useMemo<InventoryMember | null>(() => {
    if (!effectiveInventoryId) return null;
    const found = activeMembers.find(
      (m) =>
        m.userId === currentUserId ||
        normalizeUsername(m.username) === normalizeUsername(currentUsername)
    );
    if (found) return found;
    if (activeInventory && activeInventory.ownerId === currentUserId) {
      return {
        id: 'owner_virtual',
        inventoryId: effectiveInventoryId,
        userId: currentUserId,
        username: currentUsername,
        role: 'owner',
        permissions: getDefaultPermissionsForRole('owner'),
        status: 'active',
        invitedBy: currentUsername,
        joinedAt: activeInventory.createdAt,
      };
    }
    return activeMembers[0] || null;
  }, [activeMembers, activeInventory, currentUserId, currentUsername, effectiveInventoryId]);

  // Scoped entities for active inventory
  const categories = useMemo(
    () => store.categories.filter((c) => c.inventoryId === effectiveInventoryId),
    [store.categories, effectiveInventoryId]
  );
  const warehouses = useMemo(
    () => store.warehouses.filter((w) => w.inventoryId === effectiveInventoryId),
    [store.warehouses, effectiveInventoryId]
  );
  const suppliers = useMemo(
    () => store.suppliers.filter((s) => s.inventoryId === effectiveInventoryId),
    [store.suppliers, effectiveInventoryId]
  );
  const products = useMemo(
    () => store.products.filter((p) => p.inventoryId === effectiveInventoryId),
    [store.products, effectiveInventoryId]
  );
  const warehouseStocks = useMemo(
    () => (store.warehouseStocks || []).filter((ws) => ws.inventoryId === effectiveInventoryId),
    [store.warehouseStocks, effectiveInventoryId]
  );

  const getProductWarehouseStock = useCallback(
    (productId: string, warehouseId: string): number => {
      if (!warehouseId) return 0;
      const direct = warehouseStocks.find(
        (ws) => ws.productId === productId && ws.warehouseId === warehouseId
      );
      if (direct) return direct.stockQty;
      const hasAnyRows = warehouseStocks.some((ws) => ws.productId === productId);
      if (!hasAnyRows) {
        const prod = products.find((p) => p.id === productId);
        if (prod && prod.warehouseId === warehouseId) return prod.stockQty;
      }
      return 0;
    },
    [products, warehouseStocks]
  );

  const getProductStockBreakdown = useCallback(
    (productId: string) => {
      const whMap = new Map(warehouses.map((w) => [w.id, w]));
      const rows = warehouseStocks.filter((ws) => ws.productId === productId);
      if (rows.length > 0) {
        return rows
          .filter((r) => whMap.has(r.warehouseId))
          .map((r) => {
            const wh = whMap.get(r.warehouseId)!;
            return {
              warehouseId: r.warehouseId,
              warehouseName: wh.name,
              warehouseCode: wh.code,
              stockQty: r.stockQty,
              previousStockQty: r.previousStockQty,
              stockUpdatedAt: r.stockUpdatedAt,
              binLocation: r.binLocation,
            };
          })
          .sort((a, b) => b.stockQty - a.stockQty);
      }
      const prod = products.find((p) => p.id === productId);
      if (prod?.warehouseId && whMap.has(prod.warehouseId)) {
        const wh = whMap.get(prod.warehouseId)!;
        return [
          {
            warehouseId: prod.warehouseId,
            warehouseName: wh.name,
            warehouseCode: wh.code,
            stockQty: prod.stockQty,
            previousStockQty: prod.previousStockQty,
            stockUpdatedAt: prod.stockUpdatedAt,
            binLocation: prod.binLocation,
          },
        ];
      }
      return [];
    },
    [products, warehouseStocks, warehouses]
  );

  const movements = useMemo(
    () =>
      store.movements
        .filter((m) => m.inventoryId === effectiveInventoryId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [store.movements, effectiveInventoryId]
  );
  const stockCounts = useMemo(
    () =>
      store.stockCounts
        .filter((sc) => sc.inventoryId === effectiveInventoryId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [store.stockCounts, effectiveInventoryId]
  );

  // Create New Separate Inventory Workspace
  const createInventory: InventoryContextValue['createInventory'] = useCallback(
    (input) => {
      const now = new Date().toISOString();
      const id = createId('inv');
      const code = input.code.trim().toUpperCase();
      const newInv: InventoryWorkspace = {
        id,
        name: input.name.trim(),
        code,
        description: input.description?.trim() || undefined,
        ownerId: currentUserId,
        ownerUsername: currentUsername,
        currency: input.currency || 'THB',
        allowNegativeStock: Boolean(input.allowNegativeStock),
        defaultMinStock: input.defaultMinStock ?? 5,
        createdAt: now,
        updatedAt: now,
      };
      const ownerMember: InventoryMember = {
        id: createId('mem'),
        inventoryId: id,
        userId: currentUserId,
        username: currentUsername,
        displayName: 'เจ้าของคลัง (คุณ)',
        role: 'owner',
        permissions: getDefaultPermissionsForRole('owner'),
        status: 'active',
        invitedBy: currentUsername,
        joinedAt: now,
      };
      const defaultZone = {
        id: createId('wh'),
        inventoryId: id,
        name: 'จุดจัดเก็บหลัก',
        code: 'MAIN',
        address: 'โซนหลักของคลัง',
        isDefault: true,
        updatedAt: now,
      };

      commitStore((prev) => ({
        ...prev,
        inventories: [...prev.inventories, newInv],
        members: [...prev.members, ownerMember],
        warehouses: [...prev.warehouses, defaultZone],
      }));
      setActiveInventoryId(id);
      localStorage.setItem(ACTIVE_INV_KEY, id);
      runRemoteMutation(async () => {
        const res = await createInventoryInDb(newInv, ownerMember);
        if (!res.ok) return res;
        return upsertWarehouseInDb(defaultZone);
      }, `สร้างคลังใหม่ "${newInv.name}" เรียบร้อย`);
      return { ok: true, inventory: newInv };
    },
    [commitStore, currentUserId, currentUsername, runRemoteMutation]
  );

  const updateActiveInventory: InventoryContextValue['updateActiveInventory'] = useCallback(
    (patch) => {
      if (!effectiveInventoryId) return;
      const now = new Date().toISOString();
      commitStore((prev) => ({
        ...prev,
        inventories: prev.inventories.map((inv) =>
          inv.id === effectiveInventoryId ? { ...inv, ...patch, updatedAt: now } : inv
        ),
      }));
      runRemoteMutation(
        () => updateInventoryInDb(effectiveInventoryId, patch),
        'บันทึกการตั้งค่าคลังสินค้าแล้ว'
      );
    },
    [commitStore, effectiveInventoryId, runRemoteMutation]
  );

  const deleteInventory: InventoryContextValue['deleteInventory'] = useCallback(
    (inventoryId) => {
      if (store.inventories.length <= 1) {
        return { ok: false, error: 'ต้องมีคลังสินค้าอย่างน้อย 1 คลังในระบบ' };
      }
      const target = store.inventories.find((i) => i.id === inventoryId);
      if (!target) return { ok: false, error: 'ไม่พบคลังสินค้าที่ระบุ' };

      const remaining = store.inventories.filter((i) => i.id !== inventoryId);
      commitStore((prev) => ({
        inventories: prev.inventories.filter((i) => i.id !== inventoryId),
        members: prev.members.filter((m) => m.inventoryId !== inventoryId),
        invitations: (prev.invitations || []).filter((inv) => inv.inventoryId !== inventoryId),
        inviteCodes: (prev.inviteCodes || []).filter((c) => c.inventoryId !== inventoryId),
        categories: prev.categories.filter((c) => c.inventoryId !== inventoryId),
        warehouses: prev.warehouses.filter((w) => w.inventoryId !== inventoryId),
        suppliers: prev.suppliers.filter((s) => s.inventoryId !== inventoryId),
        products: prev.products.filter((p) => p.inventoryId !== inventoryId),
        warehouseStocks: (prev.warehouseStocks || []).filter((ws) => ws.inventoryId !== inventoryId),
        movements: prev.movements.filter((m) => m.inventoryId !== inventoryId),
        stockCounts: prev.stockCounts.filter((sc) => sc.inventoryId !== inventoryId),
      }));
      if (effectiveInventoryId === inventoryId && remaining[0]) {
        setActiveInventoryId(remaining[0].id);
        localStorage.setItem(ACTIVE_INV_KEY, remaining[0].id);
      }
      runRemoteMutation(() => deleteInventoryInDb(inventoryId), `ลบคลัง "${target.name}" แล้ว`);
      return { ok: true };
    },
    [commitStore, effectiveInventoryId, runRemoteMutation, store.inventories]
  );

  // Member Permissions & Remove
  const updateMemberPermissions: InventoryContextValue['updateMemberPermissions'] = useCallback(
    async (memberId, patch) => {
      const target = activeMembers.find((m) => m.id === memberId);
      if (!target) return { ok: false, error: 'ไม่พบสมาชิกที่ระบุ' };
      if (target.role === 'owner') {
        return { ok: false, error: 'ไม่สามารถแก้ไขสิทธิ์ของเจ้าของคลังหลักได้' };
      }
      const nextRole = patch.role ?? target.role;
      const nextPerms = patch.permissions ? { ...patch.permissions } : target.permissions;

      if (!canUseInvites) {
        const updatedMember: InventoryMember = {
          ...target,
          role: nextRole,
          permissions: nextPerms,
        };
        commitStore((prev) => ({
          ...prev,
          members: prev.members.map((m) => (m.id === memberId ? updatedMember : m)),
        }));
        showToast(`อัปเดตบทบาทและสิทธิ์ของ @${target.username} แล้ว`);
        return { ok: true };
      }

      const res = await updateMemberPermissionsRpc(memberId, nextRole, nextPerms);
      if (!res.ok) {
        showToast(res.error || 'อัปเดตสิทธิ์ไม่สำเร็จ', 'error');
        return { ok: false, error: res.error, errorCode: res.errorCode };
      }

      commitStore((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === memberId ? { ...m, role: nextRole, permissions: nextPerms } : m
        ),
      }));
      showToast(`อัปเดตบทบาทและสิทธิ์ของ @${target.username} แล้ว`);
      return { ok: true };
    },
    [activeMembers, canUseInvites, commitStore, showToast]
  );

  // Invitation System Actions (Direct @username + Invite Codes)
  const searchInvitableUsers: InventoryContextValue['searchInvitableUsers'] = useCallback(
    async (query) => {
      if (!canUseInvites || !effectiveInventoryId) return [];
      return searchInvitableUsersRpc(effectiveInventoryId, query);
    },
    [canUseInvites, effectiveInventoryId]
  );

  const inviteMemberByUsername: InventoryContextValue['inviteMemberByUsername'] = useCallback(
    async (input) => {
      if (!canUseInvites || !effectiveInventoryId) {
        return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อเชิญสมาชิก' };
      }
      const res = await inviteMemberByUsernameRpc({
        inventoryId: effectiveInventoryId,
        ...input,
      });
      if (!res.ok) {
        return { ok: false, error: res.error, errorCode: res.errorCode };
      }
      if (res.data) {
        const created = res.data;
        commitStore((prev) => ({
          ...prev,
          invitations: [created, ...(prev.invitations || []).filter((i) => i.id !== created.id)],
        }));
      }
      showToast(`ส่งคำเชิญถึง @${input.username.replace(/^@+/, '')} แล้ว`);
      return { ok: true };
    },
    [canUseInvites, commitStore, effectiveInventoryId, showToast]
  );

  const revokeInvitation: InventoryContextValue['revokeInvitation'] = useCallback(
    async (invitationId) => {
      if (!canUseInvites) {
        return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อยกเลิกคำเชิญ' };
      }
      const res = await revokeInvitationRpc(invitationId);
      if (!res.ok) {
        showToast(res.error || 'ยกเลิกคำเชิญไม่สำเร็จ', 'error');
        return { ok: false, error: res.error, errorCode: res.errorCode };
      }
      commitStore((prev) => ({
        ...prev,
        invitations: (prev.invitations || []).filter((i) => i.id !== invitationId),
      }));
      showToast('ยกเลิกคำเชิญเรียบร้อยแล้ว');
      return { ok: true };
    },
    [canUseInvites, commitStore, showToast]
  );

  const createInviteCode: InventoryContextValue['createInviteCode'] = useCallback(
    async (input) => {
      if (!canUseInvites || !effectiveInventoryId) {
        return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อสร้างโค้ดเชิญ' };
      }
      const res = await createInviteCodeRpc({
        inventoryId: effectiveInventoryId,
        ...input,
      });
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error };
      }
      const createdCode = res.data;
      commitStore((prev) => ({
        ...prev,
        inviteCodes: [createdCode, ...(prev.inviteCodes || []).filter((c) => c.id !== createdCode.id)],
      }));
      showToast(`สร้างโค้ดเชิญ ${createdCode.code} เรียบร้อยแล้ว`);
      return { ok: true, code: createdCode };
    },
    [canUseInvites, commitStore, effectiveInventoryId, showToast]
  );

  const updateInviteCode: InventoryContextValue['updateInviteCode'] = useCallback(
    async (codeId, patch) => {
      if (!canUseInvites) {
        return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อแก้ไขโค้ดเชิญ' };
      }
      const res = await updateInviteCodeRpc({ codeId, ...patch });
      if (!res.ok) {
        showToast(res.error || 'อัปเดตโค้ดเชิญไม่สำเร็จ', 'error');
        return { ok: false, error: res.error, errorCode: res.errorCode };
      }
      if (res.data) {
        const updated = res.data;
        commitStore((prev) => ({
          ...prev,
          inviteCodes: (prev.inviteCodes || []).map((c) => (c.id === codeId ? updated : c)),
        }));
      }
      showToast('อัปเดตโค้ดเชิญแล้ว');
      return { ok: true };
    },
    [canUseInvites, commitStore, showToast]
  );

  const revokeInviteCode: InventoryContextValue['revokeInviteCode'] = useCallback(
    async (codeId) => {
      if (!canUseInvites) {
        return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อยกเลิกโค้ดเชิญ' };
      }
      const res = await revokeInviteCodeRpc(codeId);
      if (!res.ok) {
        showToast(res.error || 'ยกเลิกโค้ดเชิญไม่สำเร็จ', 'error');
        return { ok: false, error: res.error, errorCode: res.errorCode };
      }
      const now = new Date().toISOString();
      commitStore((prev) => ({
        ...prev,
        inviteCodes: (prev.inviteCodes || []).map((c) =>
          c.id === codeId ? { ...c, revokedAt: now, status: 'revoked' } : c
        ),
      }));
      showToast('ยกเลิกโค้ดเชิญแล้ว');
      return { ok: true };
    },
    [canUseInvites, commitStore, showToast]
  );

  const listInviteCodeRedemptions: InventoryContextValue['listInviteCodeRedemptions'] = useCallback(
    async (codeId) => {
      if (!canUseInvites) return { ok: true, redemptions: [] };
      const res = await fetchInviteCodeRedemptions(codeId);
      return res.ok
        ? { ok: true, redemptions: res.data || [] }
        : { ok: false, error: res.error };
    },
    [canUseInvites]
  );

  const reviewJoinRequest: InventoryContextValue['reviewJoinRequest'] = useCallback(
    async (invitationId, approve) => {
      if (!canUseInvites) {
        return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อดำเนินการ' };
      }
      const res = await reviewJoinRequestRpc(invitationId, approve);
      if (!res.ok) {
        showToast(res.error || 'ดำเนินการไม่สำเร็จ', 'error');
        return { ok: false, error: res.error, errorCode: res.errorCode };
      }
      commitStore((prev) => ({
        ...prev,
        invitations: (prev.invitations || []).filter((i) => i.id !== invitationId),
      }));
      if (authUser) {
        void syncFromSupabase(authUser);
      }
      showToast(approve ? 'อนุมัติคำขอเข้าร่วมคลังแล้ว' : 'ปฏิเสธคำขอเข้าร่วมคลังแล้ว');
      return { ok: true };
    },
    [authUser, canUseInvites, commitStore, showToast, syncFromSupabase]
  );

  const respondInvitation: InventoryContextValue['respondInvitation'] = useCallback(
    async (invitationId, accept) => {
      if (!canUseInvites || !authUser) {
        return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อดำเนินการ' };
      }
      const targetInv = myPendingInvitations.find((i) => i.id === invitationId);
      const res = await respondInvitationRpc(invitationId, accept);
      if (!res.ok) {
        showToast(res.error || 'ตอบรับคำเชิญไม่สำเร็จ', 'error');
        await refreshMyPendingInvitations();
        return { ok: false, error: res.error, errorCode: res.errorCode };
      }
      setMyPendingInvitations((prev) => prev.filter((i) => i.id !== invitationId));
      if (accept && res.data?.inventoryId) {
        await syncFromSupabase(authUser);
        setActiveInventoryId(res.data.inventoryId);
        localStorage.setItem(ACTIVE_INV_KEY, res.data.inventoryId);
        setInventorySwitcherOpen(false);
        void invalidateInventorySearchCache();
        showToast(
          targetInv?.inventoryName
            ? `เข้าร่วมคลัง "${targetInv.inventoryName}" แล้ว`
            : 'เข้าร่วมคลังสินค้าเรียบร้อยแล้ว'
        );
        return { ok: true, inventoryId: res.data.inventoryId };
      }
      showToast('ปฏิเสธคำเชิญแล้ว', 'info');
      return { ok: true };
    },
    [authUser, canUseInvites, myPendingInvitations, refreshMyPendingInvitations, showToast, syncFromSupabase]
  );

  const previewInviteCode: InventoryContextValue['previewInviteCode'] = useCallback(
    async (code) => {
      if (!canUseInvites) {
        return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อตรวจสอบโค้ดเชิญ' };
      }
      const res = await previewInviteCodeRpc(code);
      if (!res.ok || !res.data) {
        return { ok: false, error: res.error, errorCode: res.errorCode };
      }
      return { ok: true, preview: res.data };
    },
    [canUseInvites]
  );

  const redeemInviteCode: InventoryContextValue['redeemInviteCode'] = useCallback(
    async (code) => {
      if (!canUseInvites || !authUser) {
        return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อเข้าร่วมด้วยโค้ดเชิญ' };
      }
      const res = await redeemInviteCodeRpc(code);
      if (!res.ok || !res.data) {
        return {
          ok: false,
          error: res.error,
          errorCode: res.errorCode,
          inventoryId: res.inventoryId,
        };
      }
      if (res.data.result === 'joined') {
        await syncFromSupabase(authUser);
        await refreshMyPendingInvitations();
        setActiveInventoryId(res.data.inventoryId);
        localStorage.setItem(ACTIVE_INV_KEY, res.data.inventoryId);
        setInventorySwitcherOpen(false);
        void invalidateInventorySearchCache();
        showToast(
          res.data.inventoryName
            ? `เข้าร่วมคลัง "${res.data.inventoryName}" แล้ว`
            : 'เข้าร่วมคลังสินค้าเรียบร้อยแล้ว'
        );
      } else {
        showToast('ส่งคำขอเข้าร่วมคลังแล้ว กรุณารอผู้จัดการอนุมัติ', 'info');
      }
      return {
        ok: true,
        result: res.data.result,
        inventoryId: res.data.inventoryId,
        inventoryName: res.data.inventoryName,
      };
    },
    [authUser, canUseInvites, refreshMyPendingInvitations, showToast, syncFromSupabase]
  );

  const removeMember: InventoryContextValue['removeMember'] = useCallback(
    (memberId) => {
      const target = activeMembers.find((m) => m.id === memberId);
      if (!target) return { ok: false, error: 'ไม่พบสมาชิก' };
      if (target.role === 'owner') {
        return { ok: false, error: 'ไม่สามารถลบเจ้าของคลังออกได้' };
      }
      commitStore((prev) => ({
        ...prev,
        members: prev.members.filter((m) => m.id !== memberId),
      }));
      runRemoteMutation(
        () => deleteMemberInDb(memberId),
        `ถอดถอน @${target.username} ออกจากคลังแล้ว`
      );
      return { ok: true };
    },
    [activeMembers, commitStore, runRemoteMutation]
  );

  // Products CRUD
  const saveProduct: InventoryContextValue['saveProduct'] = useCallback(
    (input) => {
      if (!effectiveInventoryId) return { ok: false, error: 'ไม่พบคลังสินค้า' };
      const cleanSku = input.sku.trim().toUpperCase();
      const dup = products.some(
        (p) => p.sku.toUpperCase() === cleanSku && p.id !== input.id
      );
      if (dup) {
        return { ok: false, error: `รหัส SKU "${cleanSku}" ซ้ำกับสินค้าที่มีอยู่แล้วในคลังนี้` };
      }

      const now = new Date().toISOString();
      if (input.id) {
        const existing = products.find((p) => p.id === input.id);
        // Stock Integrity Lock: ไม่อนุญาตให้แก้ไข stockQty ตรงๆ จากหน้าแก้ไขสินค้า ต้องผ่าน stock_movements เท่านั้น
        const lockedStockQty = existing ? existing.stockQty : input.stockQty;
        const updatedProduct: ProductItem = {
          ...(existing || {
            id: input.id,
            inventoryId: effectiveInventoryId,
            sku: cleanSku,
            name: input.name,
            unit: input.unit,
            costPrice: input.costPrice,
            sellingPrice: input.sellingPrice,
            stockQty: lockedStockQty,
            minStock: input.minStock,
            status: input.status,
            updatedAt: now,
          }),
          ...input,
          stockQty: lockedStockQty,
          id: input.id,
          sku: cleanSku,
          inventoryId: effectiveInventoryId,
          updatedAt: now,
        };
        commitStore((prev) => ({
          ...prev,
          products: prev.products.map((p) => (p.id === input.id ? updatedProduct : p)),
        }));
        runRemoteMutation(() => upsertProductInDb(updatedProduct), `อัปเดตสินค้า "${input.name}" แล้ว`);
        return { ok: true };
      }

      const { warehouseAllocations, ...baseInput } = input;
      const newId = createId('prd');

      // Normalize multi-location allocations (dedupe by warehouseId)
      const allocMap = new Map<
        string,
        { warehouseId: string; stockQty: number; binLocation?: string }
      >();
      if (Array.isArray(warehouseAllocations)) {
        for (const row of warehouseAllocations) {
          if (!row.warehouseId) continue;
          const qty = Number.isFinite(row.stockQty) ? Math.floor(row.stockQty) : 0;
          const cleanBin = row.binLocation?.trim() || undefined;
          const prev = allocMap.get(row.warehouseId);
          if (prev) {
            prev.stockQty += qty;
            if (cleanBin) prev.binLocation = cleanBin;
          } else {
            allocMap.set(row.warehouseId, {
              warehouseId: row.warehouseId,
              stockQty: qty,
              binLocation: cleanBin,
            });
          }
        }
      }
      const normalizedAllocations = Array.from(allocMap.values());
      const hasAllocations = normalizedAllocations.length > 0;
      const initialTotalQty = hasAllocations
        ? normalizedAllocations.reduce((sum, a) => sum + a.stockQty, 0)
        : baseInput.stockQty;
      const primaryWarehouseId = hasAllocations
        ? normalizedAllocations[0].warehouseId
        : baseInput.warehouseId;
      const primaryBinLocation = hasAllocations
        ? normalizedAllocations[0].binLocation || baseInput.binLocation
        : baseInput.binLocation;

      const newProduct: ProductItem = {
        ...baseInput,
        id: newId,
        sku: cleanSku,
        inventoryId: effectiveInventoryId,
        warehouseId: primaryWarehouseId,
        binLocation: primaryBinLocation,
        stockQty: initialTotalQty,
        updatedAt: now,
      };

      const initialPwsRows: ProductWarehouseStock[] = hasAllocations
        ? normalizedAllocations.map((a) => ({
            id: createId('pws'),
            inventoryId: effectiveInventoryId,
            productId: newId,
            warehouseId: a.warehouseId,
            stockQty: a.stockQty,
            binLocation: a.binLocation,
            stockUpdatedAt: a.stockQty > 0 ? now : undefined,
            updatedAt: now,
          }))
        : primaryWarehouseId
        ? [
            {
              id: createId('pws'),
              inventoryId: effectiveInventoryId,
              productId: newId,
              warehouseId: primaryWarehouseId,
              stockQty: initialTotalQty,
              binLocation: primaryBinLocation,
              stockUpdatedAt: initialTotalQty > 0 ? now : undefined,
              updatedAt: now,
            },
          ]
        : [];

      const today = getTodayDateString();
      const openingMovements: StockMovement[] = [];
      let runningQty = 0;
      if (hasAllocations) {
        for (const a of normalizedAllocations) {
          if (a.stockQty <= 0) continue;
          const whLabel = warehouses.find((w) => w.id === a.warehouseId)?.name;
          openingMovements.push({
            id: createId('mov'),
            inventoryId: effectiveInventoryId,
            productId: newId,
            warehouseId: a.warehouseId,
            type: 'IN',
            quantityChange: a.stockQty,
            beforeQty: runningQty,
            afterQty: runningQty + a.stockQty,
            unitCost: baseInput.costPrice,
            referenceNo: 'OPENING',
            note: `ยอดตั้งต้นเมื่อสร้างสินค้าใหม่${whLabel ? ` (${whLabel})` : ''}`,
            movementDate: today,
            createdBy: currentUsername,
            createdAt: now,
          });
          runningQty += a.stockQty;
        }
      } else if (initialTotalQty > 0) {
        openingMovements.push({
          id: createId('mov'),
          inventoryId: effectiveInventoryId,
          productId: newId,
          warehouseId: primaryWarehouseId,
          type: 'IN',
          quantityChange: initialTotalQty,
          beforeQty: 0,
          afterQty: initialTotalQty,
          unitCost: baseInput.costPrice,
          referenceNo: 'OPENING',
          note: 'ยอดตั้งต้นเมื่อสร้างสินค้าใหม่',
          movementDate: today,
          createdBy: currentUsername,
          createdAt: now,
        });
      }

      commitStore((prev) => ({
        ...prev,
        products: [newProduct, ...prev.products],
        warehouseStocks:
          initialPwsRows.length > 0
            ? [...(prev.warehouseStocks || []), ...initialPwsRows]
            : prev.warehouseStocks || [],
        movements:
          openingMovements.length > 0
            ? [...openingMovements, ...prev.movements]
            : prev.movements,
      }));
      runRemoteMutation(async () => {
        const prodRes = await upsertProductInDb(newProduct);
        if (!prodRes.ok) return prodRes;
        if (initialPwsRows.length > 0) {
          const pwsRes = await bulkUpsertWarehouseStocksInDb(initialPwsRows);
          if (!pwsRes.ok) return pwsRes;
        }
        if (openingMovements.length > 0) {
          await bulkInsertStockMovementsInDb(openingMovements);
        }
        return { ok: true };
      }, `เพิ่มสินค้า "${input.name}" เรียบร้อย${normalizedAllocations.length > 1 ? ` (${normalizedAllocations.length} จุดจัดเก็บ)` : ''}`);
      return { ok: true };
    },
    [commitStore, currentUsername, effectiveInventoryId, products, runRemoteMutation, warehouses]
  );

  const assignProductWarehouseStock: InventoryContextValue['assignProductWarehouseStock'] = useCallback(
    async (input) => {
      if (!effectiveInventoryId) {
        return { ok: false, error: 'ไม่พบคลังสินค้าที่ใช้งาน' };
      }
      const product = products.find((p) => p.id === input.productId);
      if (!product) return { ok: false, error: 'ไม่พบสินค้าที่เลือก' };
      const wh = warehouses.find((w) => w.id === input.warehouseId);
      if (!wh) return { ok: false, error: 'ไม่พบจุดจัดเก็บที่เลือก' };
      if (!Number.isInteger(input.stockQty) || input.stockQty < 0) {
        return { ok: false, error: 'กรุณาระบุจำนวนเป็นตัวเลขจำนวนเต็มตั้งแต่ 0 ขึ้นไป' };
      }

      const now = new Date().toISOString();
      const today = getTodayDateString();
      const existingRows = (store.warehouseStocks || []).filter(
        (ws) => ws.inventoryId === effectiveInventoryId && ws.productId === product.id
      );

      const rowsToUpsert: ProductWarehouseStock[] = [];
      // Seed legacy single-warehouse stock before splitting into multiple storage locations
      if (existingRows.length === 0 && product.warehouseId && product.stockQty !== 0) {
        rowsToUpsert.push({
          id: createId('pws'),
          inventoryId: effectiveInventoryId,
          productId: product.id,
          warehouseId: product.warehouseId,
          stockQty: product.stockQty,
          previousStockQty: product.previousStockQty,
          stockUpdatedAt: product.stockUpdatedAt,
          binLocation: product.binLocation,
          updatedAt: now,
        });
      }

      const existingTargetRow =
        existingRows.find((r) => r.warehouseId === input.warehouseId) ||
        rowsToUpsert.find((r) => r.warehouseId === input.warehouseId);
      const isNewLocation = !existingTargetRow;
      const prevWhQty = existingTargetRow ? existingTargetRow.stockQty : 0;
      const cleanBin = input.binLocation?.trim() || existingTargetRow?.binLocation;

      const targetRow: ProductWarehouseStock = {
        id: existingTargetRow?.id || createId('pws'),
        inventoryId: effectiveInventoryId,
        productId: product.id,
        warehouseId: input.warehouseId,
        stockQty: input.stockQty,
        previousStockQty: isNewLocation ? undefined : prevWhQty,
        stockUpdatedAt: now,
        binLocation: cleanBin,
        updatedAt: now,
      };

      const targetUpsertIdx = rowsToUpsert.findIndex(
        (r) => r.warehouseId === input.warehouseId
      );
      if (targetUpsertIdx >= 0) rowsToUpsert[targetUpsertIdx] = targetRow;
      else rowsToUpsert.push(targetRow);

      // Recompute total across all locations for this product
      const mergedByWh = new Map<string, number>();
      for (const r of existingRows) mergedByWh.set(r.warehouseId, r.stockQty);
      for (const r of rowsToUpsert) mergedByWh.set(r.warehouseId, r.stockQty);
      let newTotal = 0;
      for (const qty of mergedByWh.values()) newTotal += qty;

      const updatedProduct: ProductItem = {
        ...product,
        warehouseId: product.warehouseId || input.warehouseId,
        previousStockQty: product.stockQty,
        stockQty: newTotal,
        stockUpdatedAt: now,
        updatedAt: now,
      };

      const delta = input.stockQty - prevWhQty;
      const movement: StockMovement | null =
        delta !== 0
          ? {
              id: createId('mov'),
              inventoryId: effectiveInventoryId,
              productId: product.id,
              warehouseId: input.warehouseId,
              type: isNewLocation ? 'IN' : 'ADJUST',
              quantityChange: delta,
              beforeQty: isNewLocation ? 0 : prevWhQty,
              afterQty: input.stockQty,
              referenceNo: isNewLocation ? 'ADD-LOC' : 'SET-LOC',
              note:
                input.note?.trim() ||
                (isNewLocation
                  ? `เพิ่มสินค้าเข้าจุดจัดเก็บ (${wh.name})`
                  : `ปรับยอดสต็อกประจำจุดจัดเก็บ (${wh.name})`),
              movementDate: today,
              createdBy: currentUsername,
              createdAt: now,
            }
          : null;

      let movementSaved = Boolean(movement);
      if (authUser && supabase) {
        setSyncStatus('syncing');
        const prodRes = await upsertProductInDb(updatedProduct);
        if (!prodRes.ok) {
          setSyncStatus('error');
          const errMsg = prodRes.error || 'เกิดข้อผิดพลาด';
          showToast(`บันทึกไม่สำเร็จ: ${errMsg}`, 'error');
          return { ok: false, error: errMsg };
        }
        const pwsRes = await bulkUpsertWarehouseStocksInDb(rowsToUpsert);
        if (!pwsRes.ok) {
          setSyncStatus('error');
          const errMsg = pwsRes.error || 'เกิดข้อผิดพลาด';
          showToast(`บันทึกสต็อกแยกจุดจัดเก็บไม่สำเร็จ: ${errMsg}`, 'error');
          void syncFromSupabase(authUser);
          return { ok: false, error: errMsg };
        }
        if (movement) {
          const movRes = await bulkInsertStockMovementsInDb([movement]);
          movementSaved = movRes.ok;
        }
        setSyncStatus('synced');
      }

      commitStore((prev) => {
        let nextWs = prev.warehouseStocks || [];
        for (const row of rowsToUpsert) {
          const idx = nextWs.findIndex(
            (existing) =>
              existing.productId === row.productId && existing.warehouseId === row.warehouseId
          );
          if (idx >= 0) {
            nextWs = nextWs.map((existing, i) => (i === idx ? row : existing));
          } else {
            nextWs = [...nextWs, row];
          }
        }
        return {
          ...prev,
          products: prev.products.map((p) => (p.id === product.id ? updatedProduct : p)),
          warehouseStocks: nextWs,
          movements:
            movement && movementSaved ? [movement, ...prev.movements] : prev.movements,
        };
      });

      showToast(
        `${isNewLocation ? 'เพิ่ม' : 'อัพเดท'} "${product.name}" ที่จุดจัดเก็บ "${wh.name}" (${input.stockQty} ${product.unit}) แล้ว · รวม ${newTotal} ${product.unit}`,
        'success'
      );
      return { ok: true };
    },
    [
      authUser,
      commitStore,
      currentUsername,
      effectiveInventoryId,
      products,
      showToast,
      store.warehouseStocks,
      syncFromSupabase,
      warehouses,
    ]
  );

  const deleteProduct = useCallback(
    (productId: string) => {
      commitStore((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
        warehouseStocks: (prev.warehouseStocks || []).filter((ws) => ws.productId !== productId),
      }));
      runRemoteMutation(() => deleteProductInDb(productId), 'ลบรายการสินค้าแล้ว');
    },
    [commitStore, runRemoteMutation]
  );

  const deleteProducts: InventoryContextValue['deleteProducts'] = useCallback(
    async (productIds) => {
      if (!effectiveInventoryId) {
        return { ok: false, deletedCount: 0, error: 'ไม่พบคลังสินค้าที่ใช้งาน' };
      }
      const allowedIds = new Set(products.map((p) => p.id));
      const uniqueIds = Array.from(new Set(productIds.filter((id) => allowedIds.has(id))));
      if (uniqueIds.length === 0) {
        return { ok: true, deletedCount: 0 };
      }

      if (authUser && supabase) {
        setSyncStatus('syncing');
        const res = await bulkDeleteProductsInDb(uniqueIds);
        if (!res.ok) {
          setSyncStatus('error');
          const errMsg = res.error || 'เกิดข้อผิดพลาด';
          showToast(`ลบสินค้าไม่สำเร็จ: ${errMsg}`, 'error');
          return { ok: false, deletedCount: 0, error: errMsg };
        }
        setSyncStatus('synced');
      }

      const idSet = new Set(uniqueIds);
      commitStore((prev) => ({
        ...prev,
        products: prev.products.filter((p) => !idSet.has(p.id)),
        warehouseStocks: (prev.warehouseStocks || []).filter((ws) => !idSet.has(ws.productId)),
      }));
      showToast(`ลบสินค้าแล้ว ${uniqueIds.length} รายการ`, 'success');
      return { ok: true, deletedCount: uniqueIds.length };
    },
    [authUser, commitStore, effectiveInventoryId, products, showToast]
  );

  const bulkImportProducts: InventoryContextValue['bulkImportProducts'] = useCallback(
    async (input) => {
      if (!effectiveInventoryId) {
        return {
          ok: false,
          createdCount: 0,
          updatedCount: 0,
          stockUpdatedCount: 0,
          createdSuppliersCount: 0,
          createdWarehousesCount: 0,
          error: 'ไม่พบคลังสินค้าที่ใช้งาน',
        };
      }

      const now = new Date().toISOString();
      const today = getTodayDateString();
      const tempKeyToSupplierId = new Map<string, string>();
      const createdSuppliers: SupplierItem[] = input.newSuppliers.map((sup) => {
        const id = createId('sup');
        tempKeyToSupplierId.set(sup.tempKey, id);
        return {
          id,
          inventoryId: effectiveInventoryId,
          name: sup.name,
          updatedAt: now,
        };
      });

      const tempKeyToWarehouseId = new Map<string, string>();
      const createdWarehouses: WarehouseLocation[] = (input.newWarehouses || []).map((wh) => {
        const id = createId('wh');
        tempKeyToWarehouseId.set(wh.tempKey, id);
        return {
          id,
          inventoryId: effectiveInventoryId,
          name: wh.name,
          code: wh.code,
          updatedAt: now,
        };
      });

      const warehouseNameMap = new Map<string, string>();
      for (const wh of warehouses) warehouseNameMap.set(wh.id, wh.name);
      for (const wh of createdWarehouses) warehouseNameMap.set(wh.id, wh.name);

      const newlyCreatedIds = new Set<string>();
      const skuToProductId = new Map<string, string>();
      const createdProducts: ProductItem[] = input.toCreate.map((entry) => {
        const id = createId('prd');
        const cleanSku = entry.payload.sku.trim().toUpperCase();
        newlyCreatedIds.add(id);
        skuToProductId.set(cleanSku, id);
        const resolvedSupplierId = entry.supplierTempKey
          ? tempKeyToSupplierId.get(entry.supplierTempKey)
          : entry.payload.supplierId;
        const resolvedWarehouseId = entry.warehouseTempKey
          ? tempKeyToWarehouseId.get(entry.warehouseTempKey)
          : entry.payload.warehouseId;
        return {
          ...entry.payload,
          id,
          inventoryId: effectiveInventoryId,
          sku: cleanSku,
          supplierId: resolvedSupplierId,
          warehouseId: resolvedWarehouseId,
          updatedAt: now,
        };
      });

      const existingMap = new Map(products.map((p) => [p.id, p]));
      for (const p of products) {
        skuToProductId.set(p.sku.trim().toUpperCase(), p.id);
      }

      const workingProducts = new Map<string, ProductItem>();
      for (const p of createdProducts) workingProducts.set(p.id, p);

      const updatedCatalogIds = new Set<string>();
      for (const entry of input.toUpdate) {
        const existing = existingMap.get(entry.productId);
        if (!existing) continue;
        const hasCatalogChanges =
          Object.keys(entry.patch).length > 0 ||
          Boolean(entry.supplierTempKey) ||
          Boolean(entry.warehouseTempKey);
        const resolvedSupplierId = entry.supplierTempKey
          ? tempKeyToSupplierId.get(entry.supplierTempKey)
          : entry.patch.supplierId !== undefined
          ? entry.patch.supplierId
          : existing.supplierId;
        const resolvedWarehouseId = entry.warehouseTempKey
          ? tempKeyToWarehouseId.get(entry.warehouseTempKey)
          : entry.patch.warehouseId !== undefined
          ? entry.patch.warehouseId
          : existing.warehouseId;
        const nextProduct: ProductItem = {
          ...existing,
          ...entry.patch,
          // Preserve pricing, minStock, status, category, barcode, imageUrl
          stockQty: existing.stockQty,
          previousStockQty: existing.previousStockQty,
          stockUpdatedAt: existing.stockUpdatedAt,
          costPrice: existing.costPrice,
          sellingPrice: existing.sellingPrice,
          minStock: existing.minStock,
          categoryId: existing.categoryId,
          warehouseId: resolvedWarehouseId,
          barcode: existing.barcode,
          imageUrl: existing.imageUrl,
          status: existing.status,
          supplierId: resolvedSupplierId,
          updatedAt: now,
        };
        if (hasCatalogChanges) {
          updatedCatalogIds.add(existing.id);
          workingProducts.set(existing.id, nextProduct);
        }
      }

      // Apply multi-location stock updates (shifting latest -> previous)
      const stockInputs = input.stockUpdates || [];
      const pwsKey = (productId: string, warehouseId: string) => `${productId}::${warehouseId}`;
      const existingPwsMap = new Map<string, ProductWarehouseStock>();
      const existingPwsByProduct = new Map<string, ProductWarehouseStock[]>();
      for (const row of store.warehouseStocks || []) {
        if (row.inventoryId !== effectiveInventoryId) continue;
        existingPwsMap.set(pwsKey(row.productId, row.warehouseId), row);
        const list = existingPwsByProduct.get(row.productId);
        if (list) list.push(row);
        else existingPwsByProduct.set(row.productId, [row]);
      }

      const upsertedPwsMap = new Map<string, ProductWarehouseStock>();
      const beforeTotalByProductId = new Map<string, number>();
      const whTouchedProductIds = new Set<string>();
      const overallCountByProductId = new Map<string, number>();
      const stockTouchedProductIds = new Set<string>();
      const generatedMovements: StockMovement[] = [];

      for (const upd of stockInputs) {
        const cleanSku = upd.sku.trim().toUpperCase();
        const productId = upd.productId || skuToProductId.get(cleanSku);
        if (!productId) continue;

        const baseProd = workingProducts.get(productId) || existingMap.get(productId);
        if (!baseProd) continue;
        const isNewProd = newlyCreatedIds.has(productId);

        if (!beforeTotalByProductId.has(productId)) {
          beforeTotalByProductId.set(productId, isNewProd ? 0 : baseProd.stockQty);
        }

        const resolvedWhId = upd.warehouseTempKey
          ? tempKeyToWarehouseId.get(upd.warehouseTempKey)
          : upd.warehouseId;

        stockTouchedProductIds.add(productId);

        if (resolvedWhId) {
          whTouchedProductIds.add(productId);

          // Seed existing legacy single-warehouse stock before splitting into multi-warehouse rows
          if (!isNewProd && baseProd.warehouseId && baseProd.stockQty !== 0) {
            const existingRows = existingPwsByProduct.get(productId) || [];
            const alreadySeeded = Array.from(upsertedPwsMap.values()).some(
              (r) => r.productId === productId
            );
            if (existingRows.length === 0 && !alreadySeeded) {
              const seedKey = pwsKey(productId, baseProd.warehouseId);
              const seedRow: ProductWarehouseStock = {
                id: createId('pws'),
                inventoryId: effectiveInventoryId,
                productId,
                warehouseId: baseProd.warehouseId,
                stockQty: baseProd.stockQty,
                previousStockQty: baseProd.previousStockQty,
                stockUpdatedAt: baseProd.stockUpdatedAt,
                binLocation: baseProd.binLocation,
                updatedAt: now,
              };
              existingPwsMap.set(seedKey, seedRow);
              existingPwsByProduct.set(productId, [seedRow]);
              upsertedPwsMap.set(seedKey, seedRow);
            }
          }

          const key = pwsKey(productId, resolvedWhId);
          const currentRow = upsertedPwsMap.get(key) || existingPwsMap.get(key);
          const prevWhQty = currentRow ? currentRow.stockQty : 0;

          const nextRow: ProductWarehouseStock = {
            id: currentRow?.id || createId('pws'),
            inventoryId: effectiveInventoryId,
            productId,
            warehouseId: resolvedWhId,
            stockQty: upd.countedQty,
            previousStockQty: isNewProd ? undefined : prevWhQty,
            stockUpdatedAt: now,
            binLocation: upd.binLocation ?? currentRow?.binLocation ?? baseProd.binLocation,
            updatedAt: now,
          };
          upsertedPwsMap.set(key, nextRow);

          const currentProduct = workingProducts.get(productId) || baseProd;
          if (!currentProduct.warehouseId) {
            workingProducts.set(productId, { ...currentProduct, warehouseId: resolvedWhId });
          }

          if (input.recordMovements) {
            const delta = upd.countedQty - prevWhQty;
            const whLabel = warehouseNameMap.get(resolvedWhId);
            if (isNewProd && upd.countedQty > 0) {
              generatedMovements.push({
                id: createId('mov'),
                inventoryId: effectiveInventoryId,
                productId,
                warehouseId: resolvedWhId,
                type: 'IN',
                quantityChange: upd.countedQty,
                beforeQty: 0,
                afterQty: upd.countedQty,
                referenceNo: `EXCEL-${today}`,
                note: `ยอดตั้งต้นจาก Excel${whLabel ? ` (${whLabel})` : ''}`,
                movementDate: today,
                createdBy: currentUsername,
                createdAt: now,
              });
            } else if (!isNewProd && delta !== 0) {
              generatedMovements.push({
                id: createId('mov'),
                inventoryId: effectiveInventoryId,
                productId,
                warehouseId: resolvedWhId,
                type: 'ADJUST',
                quantityChange: delta,
                beforeQty: prevWhQty,
                afterQty: upd.countedQty,
                referenceNo: `EXCEL-${today}`,
                note: `อัพเดทสต็อกนับใหม่จาก Excel${whLabel ? ` (${whLabel})` : ''}`,
                movementDate: today,
                createdBy: currentUsername,
                createdAt: now,
              });
            }
          }
        } else {
          overallCountByProductId.set(productId, upd.countedQty);
          if (input.recordMovements) {
            const prevTotal = isNewProd ? 0 : baseProd.stockQty;
            const delta = upd.countedQty - prevTotal;
            if (isNewProd && upd.countedQty > 0) {
              generatedMovements.push({
                id: createId('mov'),
                inventoryId: effectiveInventoryId,
                productId,
                type: 'IN',
                quantityChange: upd.countedQty,
                beforeQty: 0,
                afterQty: upd.countedQty,
                referenceNo: `EXCEL-${today}`,
                note: 'ยอดตั้งต้นจาก Excel',
                movementDate: today,
                createdBy: currentUsername,
                createdAt: now,
              });
            } else if (!isNewProd && delta !== 0) {
              generatedMovements.push({
                id: createId('mov'),
                inventoryId: effectiveInventoryId,
                productId,
                type: 'ADJUST',
                quantityChange: delta,
                beforeQty: prevTotal,
                afterQty: upd.countedQty,
                referenceNo: `EXCEL-${today}`,
                note: 'อัพเดทสต็อกนับใหม่จาก Excel',
                movementDate: today,
                createdBy: currentUsername,
                createdAt: now,
              });
            }
          }
        }
      }

      // Finalize totals & previousStockQty on every stock-touched product
      for (const productId of stockTouchedProductIds) {
        const currentProduct = workingProducts.get(productId) || existingMap.get(productId);
        if (!currentProduct) continue;
        const isNewProd = newlyCreatedIds.has(productId);
        const beforeTotal = beforeTotalByProductId.get(productId) ?? 0;

        let newTotal = currentProduct.stockQty;
        if (whTouchedProductIds.has(productId)) {
          const mergedWhMap = new Map<string, number>();
          for (const r of existingPwsByProduct.get(productId) || []) {
            mergedWhMap.set(r.warehouseId, r.stockQty);
          }
          for (const r of upsertedPwsMap.values()) {
            if (r.productId === productId) {
              mergedWhMap.set(r.warehouseId, r.stockQty);
            }
          }
          newTotal = 0;
          for (const qty of mergedWhMap.values()) newTotal += qty;
        } else if (overallCountByProductId.has(productId)) {
          newTotal = overallCountByProductId.get(productId)!;
        }

        workingProducts.set(productId, {
          ...currentProduct,
          stockQty: newTotal,
          previousStockQty: isNewProd ? undefined : beforeTotal,
          stockUpdatedAt: now,
          updatedAt: now,
        });
      }

      const finalCreatedProducts = createdProducts.map((p) => workingProducts.get(p.id) || p);
      const finalUpdatedProducts = Array.from(workingProducts.values()).filter(
        (p) => !newlyCreatedIds.has(p.id)
      );
      const finalUpsertedPws = Array.from(upsertedPwsMap.values());
      const allProductUpserts = [...finalCreatedProducts, ...finalUpdatedProducts];

      let schemaOutdated = false;
      let movementsSaved = generatedMovements.length > 0;

      if (authUser && supabase) {
        setSyncStatus('syncing');

        if (createdSuppliers.length > 0) {
          const supRes = await bulkUpsertSuppliersInDb(createdSuppliers, (done, total) => {
            input.onProgress?.({ phase: 'suppliers', done, total });
          });
          if (!supRes.ok) {
            setSyncStatus('error');
            const errMsg = supRes.error || 'เกิดข้อผิดพลาด';
            showToast(`นำเข้าซัพพลายเออร์ไม่สำเร็จ: ${errMsg}`, 'error');
            return {
              ok: false,
              createdCount: 0,
              updatedCount: 0,
              stockUpdatedCount: 0,
              createdSuppliersCount: 0,
              createdWarehousesCount: 0,
              error: errMsg,
            };
          }
        }

        if (createdWarehouses.length > 0) {
          const whRes = await bulkUpsertWarehousesInDb(createdWarehouses, (done, total) => {
            input.onProgress?.({ phase: 'warehouses', done, total });
          });
          if (!whRes.ok) {
            setSyncStatus('error');
            const errMsg = whRes.error || 'เกิดข้อผิดพลาด';
            showToast(`สร้างจุดจัดเก็บใหม่ไม่สำเร็จ: ${errMsg}`, 'error');
            return {
              ok: false,
              createdCount: 0,
              updatedCount: 0,
              stockUpdatedCount: 0,
              createdSuppliersCount: 0,
              createdWarehousesCount: 0,
              error: errMsg,
            };
          }
        }

        if (allProductUpserts.length > 0) {
          const prodRes = await bulkUpsertProductsInDb(allProductUpserts, (done, total) => {
            input.onProgress?.({ phase: 'products', done, total });
          });
          if (!prodRes.ok) {
            setSyncStatus('error');
            const errMsg = prodRes.error || 'เกิดข้อผิดพลาด';
            showToast(`นำเข้าสินค้าไม่สำเร็จ: ${errMsg}`, 'error');
            void syncFromSupabase(authUser);
            return {
              ok: false,
              createdCount: 0,
              updatedCount: 0,
              stockUpdatedCount: 0,
              createdSuppliersCount: 0,
              createdWarehousesCount: 0,
              error: errMsg,
            };
          }
          if (prodRes.schemaOutdated) schemaOutdated = true;
        }

        if (finalUpsertedPws.length > 0) {
          const pwsRes = await bulkUpsertWarehouseStocksInDb(finalUpsertedPws, (done, total) => {
            input.onProgress?.({ phase: 'stocks', done, total });
          });
          if (!pwsRes.ok) {
            setSyncStatus('error');
            const errMsg = pwsRes.error || 'เกิดข้อผิดพลาด';
            showToast(`อัพเดทสต็อกแยกจุดจัดเก็บไม่สำเร็จ: ${errMsg}`, 'error');
            void syncFromSupabase(authUser);
            return {
              ok: false,
              createdCount: 0,
              updatedCount: 0,
              stockUpdatedCount: 0,
              createdSuppliersCount: 0,
              createdWarehousesCount: 0,
              error: errMsg,
            };
          }
          if (pwsRes.schemaOutdated) schemaOutdated = true;
        }

        if (generatedMovements.length > 0) {
          const movRes = await bulkInsertStockMovementsInDb(generatedMovements);
          movementsSaved = movRes.ok;
        }

        setSyncStatus('synced');
      }

      const updatedById = new Map(finalUpdatedProducts.map((p) => [p.id, p]));
      commitStore((prev) => {
        let nextWs = prev.warehouseStocks || [];
        for (const row of finalUpsertedPws) {
          const idx = nextWs.findIndex(
            (existing) =>
              existing.productId === row.productId && existing.warehouseId === row.warehouseId
          );
          if (idx >= 0) {
            nextWs = nextWs.map((existing, i) => (i === idx ? row : existing));
          } else {
            nextWs = [...nextWs, row];
          }
        }
        return {
          ...prev,
          suppliers:
            createdSuppliers.length > 0
              ? [...createdSuppliers, ...prev.suppliers]
              : prev.suppliers,
          warehouses:
            createdWarehouses.length > 0
              ? [...createdWarehouses, ...prev.warehouses]
              : prev.warehouses,
          products: [
            ...finalCreatedProducts,
            ...prev.products.map((p) => updatedById.get(p.id) || p),
          ],
          warehouseStocks: nextWs,
          movements:
            movementsSaved && generatedMovements.length > 0
              ? [...generatedMovements, ...prev.movements]
              : prev.movements,
        };
      });

      const createdWarehouseNames = createdWarehouses.map((w) => w.name);
      const formatWhList = (names: string[]) =>
        names.length <= 4 ? names.join(', ') : `${names.slice(0, 4).join(', ')} และอีก ${names.length - 4} แห่ง`;

      const updatedCount = new Set([...updatedCatalogIds, ...Array.from(stockTouchedProductIds).filter((id) => !newlyCreatedIds.has(id))]).size;
      const parts: string[] = [];
      if (finalCreatedProducts.length > 0) parts.push(`เพิ่มใหม่ ${finalCreatedProducts.length} รายการ`);
      if (updatedCount > 0) parts.push(`อัพเดท ${updatedCount} รายการ`);
      if (stockInputs.length > 0) parts.push(`สต็อกนับใหม่ ${stockInputs.length} จุด`);
      if (createdSuppliers.length > 0) parts.push(`ซัพพลายเออร์ใหม่ ${createdSuppliers.length} ราย`);
      if (createdWarehouses.length > 0) {
        parts.push(`เพิ่มจุดจัดเก็บใหม่: ${formatWhList(createdWarehouseNames)}`);
      }

      if (schemaOutdated) {
        showToast(
          `นำเข้าสำเร็จ (${parts.join(', ')}) แต่กรุณารัน npm run db:push เพื่อบันทึกประวัติสต็อกเดิมถาวร`,
          'warning'
        );
      } else {
        showToast(
          parts.length > 0
            ? `นำเข้าสินค้าสำเร็จ: ${parts.join(', ')}`
            : 'ไม่มีรายการสินค้าที่ต้องนำเข้า',
          'success'
        );
      }

      return {
        ok: true,
        createdCount: finalCreatedProducts.length,
        updatedCount,
        stockUpdatedCount: stockInputs.length,
        createdSuppliersCount: createdSuppliers.length,
        createdWarehousesCount: createdWarehouses.length,
        createdWarehouseNames,
        schemaOutdated,
      };
    },
    [
      authUser,
      commitStore,
      currentUsername,
      effectiveInventoryId,
      products,
      showToast,
      store.warehouseStocks,
      syncFromSupabase,
      warehouses,
    ]
  );

  // Stock Movement Recording (True Multi-Warehouse Stock Ledger)
  const recordStockMovement: InventoryContextValue['recordStockMovement'] = useCallback(
    (input) => {
      if (!effectiveInventoryId || !activeInventory) {
        return { ok: false, error: 'ไม่พบคลังสินค้าที่ใช้งาน' };
      }
      const product = products.find((p) => p.id === input.productId);
      if (!product) return { ok: false, error: 'ไม่พบสินค้าที่เลือก' };

      const targetWhId = input.warehouseId || product.warehouseId;
      const now = new Date().toISOString();

      if (input.type === 'TRANSFER') {
        const transferQty = Math.abs(input.quantity);
        if (transferQty <= 0) {
          return { ok: false, error: 'จำนวนที่โอนย้ายต้องมากกว่า 0' };
        }
        if (!targetWhId || !input.toWarehouseId) {
          return { ok: false, error: 'กรุณาระบุจุดจัดเก็บต้นทางและปลายทาง' };
        }
        if (targetWhId === input.toWarehouseId) {
          return { ok: false, error: 'จุดจัดเก็บต้นทางและปลายทางต้องไม่ซ้ำกัน' };
        }

        const fromBefore = getProductWarehouseStock(product.id, targetWhId);
        const fromAfter = fromBefore - transferQty;
        if (!activeInventory.allowNegativeStock && fromAfter < 0) {
          return {
            ok: false,
            error: `สต็อกในจุดจัดเก็บต้นทางไม่เพียงพอ (คงเหลือ ${fromBefore} ${product.unit})`,
          };
        }
        const toBefore = getProductWarehouseStock(product.id, input.toWarehouseId);
        const toAfter = toBefore + transferQty;

        const newMov: StockMovement = {
          id: createId('mov'),
          inventoryId: effectiveInventoryId,
          productId: product.id,
          warehouseId: targetWhId,
          toWarehouseId: input.toWarehouseId,
          type: 'TRANSFER',
          quantityChange: transferQty,
          beforeQty: fromBefore,
          afterQty: fromAfter,
          unitCost: input.unitCost ?? product.costPrice,
          referenceNo: input.referenceNo?.trim() || undefined,
          note: input.note?.trim() || undefined,
          movementDate: input.movementDate || getTodayDateString(),
          createdBy: currentUsername,
          createdAt: now,
        };

        commitStore((prev) => {
          let nextWs = prev.warehouseStocks || [];
          const hasAnyRow = nextWs.some((ws) => ws.productId === product.id);
          if (!hasAnyRow && product.warehouseId && product.stockQty !== 0) {
            nextWs = upsertWarehouseStockRow(nextWs, {
              inventoryId: effectiveInventoryId,
              productId: product.id,
              warehouseId: product.warehouseId,
              stockQty: product.stockQty,
              binLocation: product.binLocation,
              updatedAt: now,
            });
          }
          nextWs = upsertWarehouseStockRow(nextWs, {
            inventoryId: effectiveInventoryId,
            productId: product.id,
            warehouseId: targetWhId,
            stockQty: fromAfter,
            updatedAt: now,
          });
          nextWs = upsertWarehouseStockRow(nextWs, {
            inventoryId: effectiveInventoryId,
            productId: product.id,
            warehouseId: input.toWarehouseId!,
            stockQty: toAfter,
            updatedAt: now,
          });
          const totalAfter = nextWs
            .filter((ws) => ws.productId === product.id)
            .reduce((sum, ws) => sum + ws.stockQty, 0);

          return {
            ...prev,
            warehouseStocks: nextWs,
            products: prev.products.map((p) =>
              p.id === product.id ? { ...p, stockQty: totalAfter, updatedAt: now } : p
            ),
            movements: [newMov, ...prev.movements],
          };
        });
        runRemoteMutation(
          () => recordStockMovementInDb(newMov),
          `โอนย้าย "${product.name}" จำนวน ${transferQty} ${product.unit} แล้ว`
        );
        return { ok: true };
      }

      let delta = 0;
      if (input.type === 'IN') delta = Math.abs(input.quantity);
      else if (input.type === 'OUT') delta = -Math.abs(input.quantity);
      else if (input.type === 'ADJUST') {
        delta =
          input.adjustDirection === 'decrease'
            ? -Math.abs(input.quantity)
            : Math.abs(input.quantity);
      }

      const beforeTotal = product.stockQty;
      let afterTotal = beforeTotal + delta;

      if (targetWhId) {
        const whBefore = getProductWarehouseStock(product.id, targetWhId);
        const whAfter = whBefore + delta;
        if (!activeInventory.allowNegativeStock && whAfter < 0) {
          return {
            ok: false,
            error: `สต็อกในจุดจัดเก็บที่เลือกไม่เพียงพอ (คงเหลือ ${whBefore} ${product.unit})`,
          };
        }
      } else if (!activeInventory.allowNegativeStock && afterTotal < 0) {
        return {
          ok: false,
          error: `สต็อกคงเหลือไม่เพียงพอ (คงเหลือ ${beforeTotal} ${product.unit})`,
        };
      }

      const newMov: StockMovement = {
        id: createId('mov'),
        inventoryId: effectiveInventoryId,
        productId: product.id,
        warehouseId: targetWhId,
        type: input.type,
        quantityChange: delta,
        beforeQty: beforeTotal,
        afterQty: afterTotal,
        unitCost: input.unitCost ?? product.costPrice,
        referenceNo: input.referenceNo?.trim() || undefined,
        note: input.note?.trim() || undefined,
        movementDate: input.movementDate || getTodayDateString(),
        createdBy: currentUsername,
        createdAt: now,
      };

      commitStore((prev) => {
        let nextWs = prev.warehouseStocks || [];
        let computedTotal = afterTotal;

        if (targetWhId) {
          const hasAnyRow = nextWs.some((ws) => ws.productId === product.id);
          if (!hasAnyRow && product.warehouseId && product.stockQty !== 0) {
            nextWs = upsertWarehouseStockRow(nextWs, {
              inventoryId: effectiveInventoryId,
              productId: product.id,
              warehouseId: product.warehouseId,
              stockQty: product.stockQty,
              binLocation: product.binLocation,
              updatedAt: now,
            });
          }
          const existingRow = nextWs.find(
            (ws) => ws.productId === product.id && ws.warehouseId === targetWhId
          );
          const whBefore = existingRow ? existingRow.stockQty : 0;
          nextWs = upsertWarehouseStockRow(nextWs, {
            inventoryId: effectiveInventoryId,
            productId: product.id,
            warehouseId: targetWhId,
            stockQty: whBefore + delta,
            updatedAt: now,
          });
          computedTotal = nextWs
            .filter((ws) => ws.productId === product.id)
            .reduce((sum, ws) => sum + ws.stockQty, 0);
        }

        return {
          ...prev,
          warehouseStocks: nextWs,
          products: prev.products.map((p) =>
            p.id === product.id
              ? {
                  ...p,
                  stockQty: computedTotal,
                  costPrice:
                    input.type === 'IN' && typeof input.unitCost === 'number' && input.unitCost > 0
                      ? input.unitCost
                      : p.costPrice,
                  updatedAt: now,
                }
              : p
          ),
          movements: [
            { ...newMov, afterQty: computedTotal },
            ...prev.movements,
          ],
        };
      });
      runRemoteMutation(
        () => recordStockMovementInDb(newMov),
        `บันทึก ${input.type} สำหรับ "${product.name}" แล้ว`
      );
      return { ok: true };
    },
    [
      activeInventory,
      commitStore,
      currentUsername,
      effectiveInventoryId,
      getProductWarehouseStock,
      products,
      runRemoteMutation,
    ]
  );

  // Commit Stock Count Audit
  const commitStockCount: InventoryContextValue['commitStockCount'] = useCallback(
    (input) => {
      if (!effectiveInventoryId) return { ok: false, adjustedCount: 0, error: 'ไม่พบคลังสินค้า' };
      const changedLines = input.lines.filter((l) => l.variance !== 0);
      const now = new Date().toISOString();
      const totalVarianceUnits = changedLines.reduce((acc, l) => acc + l.variance, 0);

      const countRecord = {
        id: createId('cnt'),
        inventoryId: effectiveInventoryId,
        warehouseId: input.warehouseId,
        countDate: input.countDate,
        note: input.note?.trim() || undefined,
        items: input.lines,
        totalVarianceUnits,
        createdBy: currentUsername,
        createdAt: now,
      };

      const productMap = new Map(products.map((p) => [p.id, p]));
      const adjustMovements: StockMovement[] = changedLines.map((line) => {
        const prod = productMap.get(line.productId);
        const targetWhId = input.warehouseId || prod?.warehouseId;
        const beforeTotal = prod?.stockQty ?? line.systemQty;
        return {
          id: createId('mov'),
          inventoryId: effectiveInventoryId,
          productId: line.productId,
          warehouseId: targetWhId,
          type: 'ADJUST',
          quantityChange: line.variance,
          beforeQty: beforeTotal,
          afterQty: beforeTotal + line.variance,
          referenceNo: `AUDIT-${input.countDate}`,
          note: input.note?.trim() || 'ปรับยอดจากการตรวจนับสต็อกจริง',
          movementDate: input.countDate,
          createdBy: currentUsername,
          createdAt: now,
        };
      });

      commitStore((prev) => {
        let nextWs = prev.warehouseStocks || [];
        const updatedTotals = new Map<string, { prevQty: number; nextQty: number }>();

        for (const line of changedLines) {
          const prod = prev.products.find((p) => p.id === line.productId);
          if (!prod) continue;
          const targetWhId = input.warehouseId || prod.warehouseId;

          if (targetWhId) {
            const hasAnyRow = nextWs.some((ws) => ws.productId === prod.id);
            if (!hasAnyRow && prod.warehouseId && prod.stockQty !== 0) {
              nextWs = upsertWarehouseStockRow(nextWs, {
                inventoryId: effectiveInventoryId,
                productId: prod.id,
                warehouseId: prod.warehouseId,
                stockQty: prod.stockQty,
                previousStockQty: prod.previousStockQty,
                stockUpdatedAt: prod.stockUpdatedAt,
                binLocation: prod.binLocation,
                updatedAt: now,
              });
            }
            const existingRow = nextWs.find(
              (ws) => ws.productId === prod.id && ws.warehouseId === targetWhId
            );
            const prevWhQty = existingRow ? existingRow.stockQty : 0;
            const nextQty = input.warehouseId ? line.countedQty : prevWhQty + line.variance;
            nextWs = upsertWarehouseStockRow(nextWs, {
              inventoryId: effectiveInventoryId,
              productId: prod.id,
              warehouseId: targetWhId,
              stockQty: nextQty,
              previousStockQty: prevWhQty,
              stockUpdatedAt: now,
              updatedAt: now,
            });
            const totalAfter = nextWs
              .filter((ws) => ws.productId === prod.id)
              .reduce((sum, ws) => sum + ws.stockQty, 0);
            updatedTotals.set(prod.id, { prevQty: prod.stockQty, nextQty: totalAfter });
          } else {
            updatedTotals.set(prod.id, { prevQty: prod.stockQty, nextQty: line.countedQty });
          }
        }

        return {
          ...prev,
          warehouseStocks: nextWs,
          products: prev.products.map((p) => {
            const entry = updatedTotals.get(p.id);
            return entry
              ? {
                  ...p,
                  previousStockQty: entry.prevQty,
                  stockQty: entry.nextQty,
                  stockUpdatedAt: now,
                  updatedAt: now,
                }
              : p;
          }),
          movements: [...adjustMovements, ...prev.movements],
          stockCounts: [countRecord, ...prev.stockCounts],
        };
      });
      runRemoteMutation(
        () => commitStockCountInDb(countRecord, adjustMovements),
        `บันทึกการตรวจนับสต็อกเรียบร้อย (ปรับยอด ${changedLines.length} รายการ)`
      );
      return { ok: true, adjustedCount: changedLines.length };
    },
    [commitStore, currentUsername, effectiveInventoryId, products, runRemoteMutation]
  );

  // Categories, Warehouses, Suppliers CRUD
  const saveCategory: InventoryContextValue['saveCategory'] = useCallback(
    (input) => {
      if (!effectiveInventoryId) return undefined;
      const now = new Date().toISOString();
      const id = input.id ?? createId('cat');
      const nextCat = { ...input, id, inventoryId: effectiveInventoryId, updatedAt: now };
      commitStore((prev) => ({
        ...prev,
        categories: input.id
          ? prev.categories.map((c) => (c.id === input.id ? nextCat : c))
          : [nextCat, ...prev.categories],
      }));
      runRemoteMutation(
        () => upsertCategoryInDb(nextCat),
        input.id ? 'อัปเดตหมวดหมู่แล้ว' : 'เพิ่มหมวดหมู่สินค้าแล้ว'
      );
      return id;
    },
    [commitStore, effectiveInventoryId, runRemoteMutation]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      commitStore((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== categoryId),
        products: prev.products.map((p) =>
          p.categoryId === categoryId ? { ...p, categoryId: undefined } : p
        ),
      }));
      runRemoteMutation(() => deleteCategoryInDb(categoryId), 'ลบหมวดหมู่สินค้าแล้ว');
    },
    [commitStore, runRemoteMutation]
  );

  const saveWarehouse: InventoryContextValue['saveWarehouse'] = useCallback(
    (input) => {
      if (!effectiveInventoryId) return undefined;
      const now = new Date().toISOString();
      const id = input.id ?? createId('wh');
      const nextWh = { ...input, id, inventoryId: effectiveInventoryId, updatedAt: now };
      commitStore((prev) => ({
        ...prev,
        warehouses: input.id
          ? prev.warehouses.map((w) => (w.id === input.id ? nextWh : w))
          : [nextWh, ...prev.warehouses],
      }));
      runRemoteMutation(
        () => upsertWarehouseInDb(nextWh),
        input.id ? 'อัปเดตจุดจัดเก็บแล้ว' : 'เพิ่มจุดจัดเก็บใหม่แล้ว'
      );
      return id;
    },
    [commitStore, effectiveInventoryId, runRemoteMutation]
  );

  const bulkCreateWarehouses: InventoryContextValue['bulkCreateWarehouses'] = useCallback(
    async (items) => {
      if (!effectiveInventoryId) {
        return { ok: false, created: [], error: 'ไม่พบคลังสินค้าที่ใช้งาน' };
      }
      const existingNames = new Set(
        warehouses.map((w) => w.name.replace(/\s+/g, ' ').trim().toLowerCase())
      );
      const usedCodes = new Set(warehouses.map((w) => w.code.trim().toUpperCase()));
      const now = new Date().toISOString();
      const created: WarehouseLocation[] = [];

      for (const item of items) {
        const cleanName = item.name.replace(/\s+/g, ' ').trim();
        if (!cleanName) continue;
        const nameKey = cleanName.toLowerCase();
        if (existingNames.has(nameKey)) continue;
        existingNames.add(nameKey);

        const baseCode = (item.code || `WH-${warehouses.length + created.length + 1}`)
          .trim()
          .toUpperCase();
        let finalCode = baseCode;
        let suffix = 2;
        while (usedCodes.has(finalCode)) {
          finalCode = `${baseCode}-${suffix}`;
          suffix++;
        }
        usedCodes.add(finalCode);

        created.push({
          id: createId('wh'),
          inventoryId: effectiveInventoryId,
          name: cleanName,
          code: finalCode,
          updatedAt: now,
        });
      }

      if (created.length === 0) {
        return { ok: true, created: [] };
      }

      if (authUser && supabase) {
        setSyncStatus('syncing');
        const res = await bulkUpsertWarehousesInDb(created);
        if (!res.ok) {
          setSyncStatus('error');
          const errMsg = res.error || 'เกิดข้อผิดพลาด';
          showToast(`สร้างจุดจัดเก็บไม่สำเร็จ: ${errMsg}`, 'error');
          return { ok: false, created: [], error: errMsg };
        }
        setSyncStatus('synced');
      }

      commitStore((prev) => ({
        ...prev,
        warehouses: [...created, ...prev.warehouses],
      }));

      const names = created.map((w) => w.name);
      const preview =
        names.length <= 4
          ? names.join(', ')
          : `${names.slice(0, 4).join(', ')} และอีก ${names.length - 4} แห่ง`;
      showToast(`เพิ่มสถานที่เก็บใหม่ให้เรียบร้อยแล้ว: ${preview}`, 'success');
      return { ok: true, created };
    },
    [authUser, commitStore, effectiveInventoryId, showToast, warehouses]
  );

  const deleteWarehouse = useCallback(
    (warehouseId: string) => {
      commitStore((prev) => {
        const nextWs = (prev.warehouseStocks || []).filter((ws) => ws.warehouseId !== warehouseId);
        const affectedProductIds = new Set(
          (prev.warehouseStocks || [])
            .filter((ws) => ws.warehouseId === warehouseId)
            .map((ws) => ws.productId)
        );
        return {
          ...prev,
          warehouses: prev.warehouses.filter((w) => w.id !== warehouseId),
          warehouseStocks: nextWs,
          products: prev.products.map((p) => {
            const nextWhId = p.warehouseId === warehouseId ? undefined : p.warehouseId;
            if (!affectedProductIds.has(p.id)) {
              return nextWhId === p.warehouseId ? p : { ...p, warehouseId: nextWhId };
            }
            const recomputedQty = nextWs
              .filter((ws) => ws.productId === p.id)
              .reduce((sum, ws) => sum + ws.stockQty, 0);
            return { ...p, warehouseId: nextWhId, stockQty: recomputedQty };
          }),
        };
      });
      runRemoteMutation(() => deleteWarehouseInDb(warehouseId), 'ลบจุดจัดเก็บแล้ว');
    },
    [commitStore, runRemoteMutation]
  );

  const saveSupplier: InventoryContextValue['saveSupplier'] = useCallback(
    (input) => {
      if (!effectiveInventoryId) return undefined;
      const now = new Date().toISOString();
      const id = input.id ?? createId('sup');
      const nextSup = { ...input, id, inventoryId: effectiveInventoryId, updatedAt: now };
      commitStore((prev) => ({
        ...prev,
        suppliers: input.id
          ? prev.suppliers.map((s) => (s.id === input.id ? nextSup : s))
          : [nextSup, ...prev.suppliers],
      }));
      runRemoteMutation(
        () => upsertSupplierInDb(nextSup),
        input.id ? 'อัปเดตข้อมูลซัพพลายเออร์แล้ว' : 'เพิ่มซัพพลายเออร์ใหม่แล้ว'
      );
      return id;
    },
    [commitStore, effectiveInventoryId, runRemoteMutation]
  );

  const deleteSupplier = useCallback(
    (supplierId: string) => {
      commitStore((prev) => ({
        ...prev,
        suppliers: prev.suppliers.filter((s) => s.id !== supplierId),
        products: prev.products.map((p) =>
          p.supplierId === supplierId ? { ...p, supplierId: undefined } : p
        ),
      }));
      runRemoteMutation(() => deleteSupplierInDb(supplierId), 'ลบซัพพลายเออร์แล้ว');
    },
    [commitStore, runRemoteMutation]
  );

  // Backup / Restore
  const exportBackupJson = useCallback(() => JSON.stringify(store, null, 2), [store]);

  const importBackupJson = useCallback(
    (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as InventoryStoreData;
        if (!parsed || !Array.isArray(parsed.inventories) || !Array.isArray(parsed.products)) {
          return { ok: false, error: 'โครงสร้างไฟล์สำรองข้อมูลไม่ถูกต้อง' };
        }
        commitStore(() => normalizeStoreData(parsed));
        if (parsed.inventories[0]) {
          setActiveInventoryId(parsed.inventories[0].id);
          localStorage.setItem(ACTIVE_INV_KEY, parsed.inventories[0].id);
        }
        showToast('นำเข้าข้อมูลสำรองเรียบร้อยแล้ว');
        return { ok: true };
      } catch {
        return { ok: false, error: 'ไม่สามารถอ่านไฟล์ JSON ได้' };
      }
    },
    [commitStore, showToast]
  );

  const resetDemoData = useCallback(() => {
    const sample = createSampleInventoryStore(currentUserId, currentUsername);
    commitStore(() => sample);
    if (sample.inventories[0]) {
      setActiveInventoryId(sample.inventories[0].id);
      localStorage.setItem(ACTIVE_INV_KEY, sample.inventories[0].id);
    }
    showToast('รีเซ็ตข้อมูลตัวอย่างเริ่มต้นเรียบร้อย');
  }, [commitStore, currentUserId, currentUsername, showToast]);

  // Auth Actions
  const enterLocalGuestMode = useCallback(() => {
    const demoStore = createSampleInventoryStore();
    setStore(demoStore);
    setActiveInventoryId(demoStore.inventories[0]?.id || '');
    setSyncStatus('local');
    setLocalGuestMode(true);
    localStorage.setItem(GUEST_MODE_KEY, '1');
    showToast('เข้าสู่ระบบโหมด Local Demo แล้ว');
  }, [showToast]);

  const signIn = useCallback(
    async (username: string, password: string): Promise<AuthActionResult> => {
      if (!supabase) {
        enterLocalGuestMode();
        return { ok: true };
      }
      const email = usernameToSupabaseEmail(username);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, error: translateAuthError(error.message) };
      showToast('เข้าสู่ระบบสำเร็จ');
      return { ok: true };
    },
    [enterLocalGuestMode, showToast]
  );

  const signUp = useCallback(
    async (username: string, password: string): Promise<AuthActionResult> => {
      if (!supabase) {
        enterLocalGuestMode();
        return { ok: true };
      }
      const cleaned = normalizeUsername(username);
      const email = usernameToSupabaseEmail(cleaned);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username: cleaned } },
      });
      if (error) return { ok: false, error: translateAuthError(error.message) };
      if (data.user) {
        const fresh = createFreshMemberStore(data.user.id, cleaned);
        try {
          localStorage.setItem(getStorageKeyForUser(data.user.id), JSON.stringify(fresh));
        } catch {
          // ignore storage quota errors
        }
      }
      showToast('สมัครสมาชิกเรียบร้อยแล้ว');
      return { ok: true };
    },
    [enterLocalGuestMode, showToast]
  );

  const signOut = useCallback(async () => {
    if (supabase && authUser) {
      await supabase.auth.signOut();
    }
    setAuthUser(null);
    setLocalGuestMode(false);
    localStorage.removeItem(GUEST_MODE_KEY);
    showToast('ออกจากระบบแล้ว');
  }, [authUser, showToast]);

  const value: InventoryContextValue = {
    store,
    storeRevision,
    inventories,
    activeInventoryId: effectiveInventoryId,
    activeInventory,
    selectInventory,
    inventorySwitcherOpen,
    setInventorySwitcherOpen,
    activeMembers,
    currentMembership,
    activeInvitations,
    activeInviteCodes,
    categories,
    warehouses,
    suppliers,
    products,
    warehouseStocks,
    getProductWarehouseStock,
    getProductStockBreakdown,
    movements,
    stockCounts,
    createInventory,
    updateActiveInventory,
    deleteInventory,
    updateMemberPermissions,
    removeMember,
    canUseInvites,
    myPendingInvitations,
    pendingJoinCode,
    setPendingJoinCode,
    searchInvitableUsers,
    inviteMemberByUsername,
    revokeInvitation,
    createInviteCode,
    updateInviteCode,
    revokeInviteCode,
    listInviteCodeRedemptions,
    reviewJoinRequest,
    refreshMyPendingInvitations,
    respondInvitation,
    previewInviteCode,
    redeemInviteCode,
    saveProduct,
    assignProductWarehouseStock,
    bulkImportProducts,
    deleteProduct,
    deleteProducts,
    recordStockMovement,
    commitStockCount,
    saveCategory,
    deleteCategory,
    saveWarehouse,
    bulkCreateWarehouses,
    deleteWarehouse,
    saveSupplier,
    deleteSupplier,
    exportBackupJson,
    importBackupJson,
    resetDemoData,
    isInitialized,
    authUser,
    authLoading,
    localGuestMode,
    syncStatus,
    enterLocalGuestMode,
    signIn,
    signUp,
    signOut,
    theme,
    toggleTheme,
    showToast,
  };

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
};
