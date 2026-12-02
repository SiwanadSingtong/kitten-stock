'use client';

import type { User } from '@supabase/supabase-js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InventoryContext, type AuthActionResult, type InventoryContextValue } from '@/context/InventoryContext';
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
  updateInventoryInDb,
  upsertCategoryInDb,
  upsertMemberInDb,
  upsertProductInDb,
  upsertSupplierInDb,
  upsertWarehouseInDb,
} from '@/lib/supabaseSync';
import { invalidateInventorySearchCache } from '@/lib/useInventorySearch';
import type {
  AuthUserInfo,
  InventoryMember,
  InventoryStoreData,
  InventoryWorkspace,
  ProductItem,
  StockMovement,
  SyncStatus,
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
    return parsed;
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

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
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
        showToast(`ซิงก์ข้อมูลจาก Supabase ไม่สำเร็จ: ${res.error || 'เกิดข้อผิดพลาด'}`);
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

  const applyUserSession = useCallback(
    (user: AuthUserInfo | null) => {
      if (!user) {
        const demoStore = createSampleInventoryStore();
        setStore(demoStore);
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
    (fn: () => Promise<{ ok: boolean; error?: string }>) => {
      if (!authUser || !supabase) return;
      setSyncStatus('syncing');
      void fn().then((res) => {
        if (!res.ok) {
          setSyncStatus('error');
          showToast(`ซิงก์ข้อมูลไม่สำเร็จ: ${res.error || 'เกิดข้อผิดพลาด'}`);
          void syncFromSupabase(authUser);
          return;
        }
        setSyncStatus('synced');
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
      });
      showToast(`สร้างคลังใหม่ "${newInv.name}" เรียบร้อย`);
      return { ok: true, inventory: newInv };
    },
    [commitStore, currentUserId, currentUsername, runRemoteMutation, showToast]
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
      runRemoteMutation(() => updateInventoryInDb(effectiveInventoryId, patch));
      showToast('บันทึกการตั้งค่าคลังสินค้าแล้ว');
    },
    [commitStore, effectiveInventoryId, runRemoteMutation, showToast]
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
        categories: prev.categories.filter((c) => c.inventoryId !== inventoryId),
        warehouses: prev.warehouses.filter((w) => w.inventoryId !== inventoryId),
        suppliers: prev.suppliers.filter((s) => s.inventoryId !== inventoryId),
        products: prev.products.filter((p) => p.inventoryId !== inventoryId),
        movements: prev.movements.filter((m) => m.inventoryId !== inventoryId),
        stockCounts: prev.stockCounts.filter((sc) => sc.inventoryId !== inventoryId),
      }));
      if (effectiveInventoryId === inventoryId && remaining[0]) {
        setActiveInventoryId(remaining[0].id);
        localStorage.setItem(ACTIVE_INV_KEY, remaining[0].id);
      }
      runRemoteMutation(() => deleteInventoryInDb(inventoryId));
      showToast(`ลบคลัง "${target.name}" แล้ว`);
      return { ok: true };
    },
    [commitStore, effectiveInventoryId, runRemoteMutation, showToast, store.inventories]
  );

  // Invite Member & Granular Permission Control
  const inviteMember: InventoryContextValue['inviteMember'] = useCallback(
    (input) => {
      if (!effectiveInventoryId) return { ok: false, error: 'ไม่พบคลังสินค้าที่ใช้งาน' };
      const cleanedUsername = normalizeUsername(input.username);
      const duplicate = activeMembers.some(
        (m) => normalizeUsername(m.username) === cleanedUsername
      );
      if (duplicate) {
        return { ok: false, error: `ผู้ใช้ @${cleanedUsername} เป็นสมาชิกในคลังนี้อยู่แล้ว` };
      }
      const newMember: InventoryMember = {
        id: createId('mem'),
        inventoryId: effectiveInventoryId,
        username: cleanedUsername,
        displayName: input.displayName?.trim() || cleanedUsername,
        role: input.role,
        permissions: { ...input.permissions },
        status: 'invited',
        invitedBy: currentUsername,
        joinedAt: new Date().toISOString(),
      };
      commitStore((prev) => ({
        ...prev,
        members: [...prev.members, newMember],
      }));
      runRemoteMutation(() => upsertMemberInDb(newMember));
      showToast(`เชิญ @${cleanedUsername} เข้าสู่คลังเรียบร้อยแล้ว`);
      return { ok: true };
    },
    [activeMembers, commitStore, currentUsername, effectiveInventoryId, runRemoteMutation, showToast]
  );

  const updateMemberPermissions: InventoryContextValue['updateMemberPermissions'] = useCallback(
    (memberId, patch) => {
      const target = activeMembers.find((m) => m.id === memberId);
      if (!target) return { ok: false, error: 'ไม่พบสมาชิกที่ระบุ' };
      if (target.role === 'owner') {
        return { ok: false, error: 'ไม่สามารถแก้ไขสิทธิ์ของเจ้าของคลังหลักได้' };
      }
      const updatedMember: InventoryMember = {
        ...target,
        role: patch.role ?? target.role,
        permissions: patch.permissions ? { ...patch.permissions } : target.permissions,
      };
      commitStore((prev) => ({
        ...prev,
        members: prev.members.map((m) => (m.id === memberId ? updatedMember : m)),
      }));
      runRemoteMutation(() => upsertMemberInDb(updatedMember));
      showToast(`อัปเดตบทบาทและสิทธิ์ของ @${target.username} แล้ว`);
      return { ok: true };
    },
    [activeMembers, commitStore, runRemoteMutation, showToast]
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
      runRemoteMutation(() => deleteMemberInDb(memberId));
      showToast(`ถอดถอน @${target.username} ออกจากคลังแล้ว`);
      return { ok: true };
    },
    [activeMembers, commitStore, runRemoteMutation, showToast]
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
        const updatedProduct: ProductItem = {
          ...(existing || {
            id: input.id,
            inventoryId: effectiveInventoryId,
            sku: cleanSku,
            name: input.name,
            unit: input.unit,
            costPrice: input.costPrice,
            sellingPrice: input.sellingPrice,
            stockQty: input.stockQty,
            minStock: input.minStock,
            status: input.status,
            updatedAt: now,
          }),
          ...input,
          id: input.id,
          sku: cleanSku,
          inventoryId: effectiveInventoryId,
          updatedAt: now,
        };
        commitStore((prev) => ({
          ...prev,
          products: prev.products.map((p) => (p.id === input.id ? updatedProduct : p)),
        }));
        runRemoteMutation(() => upsertProductInDb(updatedProduct));
        showToast(`อัปเดตสินค้า "${input.name}" แล้ว`);
        return { ok: true };
      }

      const newId = createId('prd');
      const newProduct: ProductItem = {
        ...input,
        id: newId,
        sku: cleanSku,
        inventoryId: effectiveInventoryId,
        updatedAt: now,
      };

      const openingMovement: StockMovement | null =
        input.stockQty > 0
          ? {
              id: createId('mov'),
              inventoryId: effectiveInventoryId,
              productId: newId,
              warehouseId: input.warehouseId,
              type: 'IN',
              quantityChange: input.stockQty,
              beforeQty: 0,
              afterQty: input.stockQty,
              unitCost: input.costPrice,
              referenceNo: 'OPENING',
              note: 'ยอดตั้งต้นเมื่อสร้างสินค้าใหม่',
              movementDate: getTodayDateString(),
              createdBy: currentUsername,
              createdAt: now,
            }
          : null;

      commitStore((prev) => ({
        ...prev,
        products: [newProduct, ...prev.products],
        movements: openingMovement ? [openingMovement, ...prev.movements] : prev.movements,
      }));
      runRemoteMutation(async () => {
        if (openingMovement) {
          const prodRes = await upsertProductInDb({ ...newProduct, stockQty: 0 });
          if (!prodRes.ok) return prodRes;
          return recordStockMovementInDb(openingMovement);
        }
        return upsertProductInDb(newProduct);
      });
      showToast(`เพิ่มสินค้า "${input.name}" เรียบร้อย`);
      return { ok: true };
    },
    [commitStore, currentUsername, effectiveInventoryId, products, runRemoteMutation, showToast]
  );

  const deleteProduct = useCallback(
    (productId: string) => {
      commitStore((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
      }));
      runRemoteMutation(() => deleteProductInDb(productId));
      showToast('ลบรายการสินค้าแล้ว');
    },
    [commitStore, runRemoteMutation, showToast]
  );

  // Stock Movement Recording
  const recordStockMovement: InventoryContextValue['recordStockMovement'] = useCallback(
    (input) => {
      if (!effectiveInventoryId || !activeInventory) {
        return { ok: false, error: 'ไม่พบคลังสินค้าที่ใช้งาน' };
      }
      const product = products.find((p) => p.id === input.productId);
      if (!product) return { ok: false, error: 'ไม่พบสินค้าที่เลือก' };

      let delta = 0;
      if (input.type === 'IN') delta = Math.abs(input.quantity);
      else if (input.type === 'OUT') delta = -Math.abs(input.quantity);
      else if (input.type === 'ADJUST') {
        delta =
          input.adjustDirection === 'decrease'
            ? -Math.abs(input.quantity)
            : Math.abs(input.quantity);
      } else if (input.type === 'TRANSFER') {
        delta = 0; // Transfer moves warehouse location without changing total warehouse stock
      }

      const beforeQty = product.stockQty;
      const afterQty = beforeQty + delta;

      if (!activeInventory.allowNegativeStock && afterQty < 0) {
        return {
          ok: false,
          error: `สต็อกคงเหลือไม่เพียงพอ (คงเหลือ ${beforeQty} ${product.unit})`,
        };
      }

      const now = new Date().toISOString();
      const newMov: StockMovement = {
        id: createId('mov'),
        inventoryId: effectiveInventoryId,
        productId: product.id,
        warehouseId: input.warehouseId || product.warehouseId,
        toWarehouseId: input.type === 'TRANSFER' ? input.toWarehouseId : undefined,
        type: input.type,
        quantityChange: delta,
        beforeQty,
        afterQty,
        unitCost: input.unitCost ?? product.costPrice,
        referenceNo: input.referenceNo?.trim() || undefined,
        note: input.note?.trim() || undefined,
        movementDate: input.movementDate || getTodayDateString(),
        createdBy: currentUsername,
        createdAt: now,
      };

      commitStore((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === product.id
            ? {
                ...p,
                stockQty: afterQty,
                warehouseId:
                  input.type === 'TRANSFER' && input.toWarehouseId
                    ? input.toWarehouseId
                    : p.warehouseId,
                costPrice:
                  input.type === 'IN' && typeof input.unitCost === 'number' && input.unitCost > 0
                    ? input.unitCost
                    : p.costPrice,
                updatedAt: now,
              }
            : p
        ),
        movements: [newMov, ...prev.movements],
      }));
      runRemoteMutation(() => recordStockMovementInDb(newMov));

      showToast(`บันทึก ${input.type} สำหรับ "${product.name}" แล้ว`);
      return { ok: true };
    },
    [activeInventory, commitStore, currentUsername, effectiveInventoryId, products, runRemoteMutation, showToast]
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

      const adjustMovements: StockMovement[] = changedLines.map((line) => ({
        id: createId('mov'),
        inventoryId: effectiveInventoryId,
        productId: line.productId,
        warehouseId: input.warehouseId,
        type: 'ADJUST',
        quantityChange: line.variance,
        beforeQty: line.systemQty,
        afterQty: line.countedQty,
        referenceNo: `AUDIT-${input.countDate}`,
        note: input.note?.trim() || 'ปรับยอดจากการตรวจนับสต็อกจริง',
        movementDate: input.countDate,
        createdBy: currentUsername,
        createdAt: now,
      }));

      const countedMap = new Map(changedLines.map((l) => [l.productId, l.countedQty]));

      commitStore((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          countedMap.has(p.id) ? { ...p, stockQty: countedMap.get(p.id)!, updatedAt: now } : p
        ),
        movements: [...adjustMovements, ...prev.movements],
        stockCounts: [countRecord, ...prev.stockCounts],
      }));
      runRemoteMutation(() => commitStockCountInDb(countRecord, adjustMovements));

      showToast(`บันทึกการตรวจนับสต็อกเรียบร้อย (ปรับยอด ${changedLines.length} รายการ)`);
      return { ok: true, adjustedCount: changedLines.length };
    },
    [commitStore, currentUsername, effectiveInventoryId, runRemoteMutation, showToast]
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
      runRemoteMutation(() => upsertCategoryInDb(nextCat));
      showToast(input.id ? 'อัปเดตหมวดหมู่แล้ว' : 'เพิ่มหมวดหมู่สินค้าแล้ว');
      return id;
    },
    [commitStore, effectiveInventoryId, runRemoteMutation, showToast]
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
      runRemoteMutation(() => deleteCategoryInDb(categoryId));
      showToast('ลบหมวดหมู่สินค้าแล้ว');
    },
    [commitStore, runRemoteMutation, showToast]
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
      runRemoteMutation(() => upsertWarehouseInDb(nextWh));
      showToast(input.id ? 'อัปเดตจุดจัดเก็บแล้ว' : 'เพิ่มจุดจัดเก็บใหม่แล้ว');
      return id;
    },
    [commitStore, effectiveInventoryId, runRemoteMutation, showToast]
  );

  const deleteWarehouse = useCallback(
    (warehouseId: string) => {
      commitStore((prev) => ({
        ...prev,
        warehouses: prev.warehouses.filter((w) => w.id !== warehouseId),
        products: prev.products.map((p) =>
          p.warehouseId === warehouseId ? { ...p, warehouseId: undefined } : p
        ),
      }));
      runRemoteMutation(() => deleteWarehouseInDb(warehouseId));
      showToast('ลบจุดจัดเก็บแล้ว');
    },
    [commitStore, runRemoteMutation, showToast]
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
      runRemoteMutation(() => upsertSupplierInDb(nextSup));
      showToast(input.id ? 'อัปเดตข้อมูลซัพพลายเออร์แล้ว' : 'เพิ่มซัพพลายเออร์ใหม่แล้ว');
      return id;
    },
    [commitStore, effectiveInventoryId, runRemoteMutation, showToast]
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
      runRemoteMutation(() => deleteSupplierInDb(supplierId));
      showToast('ลบซัพพลายเออร์แล้ว');
    },
    [commitStore, runRemoteMutation, showToast]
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
        commitStore(() => parsed);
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
    categories,
    warehouses,
    suppliers,
    products,
    movements,
    stockCounts,
    createInventory,
    updateActiveInventory,
    deleteInventory,
    inviteMember,
    updateMemberPermissions,
    removeMember,
    saveProduct,
    deleteProduct,
    recordStockMovement,
    commitStockCount,
    saveCategory,
    deleteCategory,
    saveWarehouse,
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
    toastMessage,
    showToast,
  };

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
};
