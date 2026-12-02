'use client';

import { createContext, useContext } from 'react';
import type {
  AuthUserInfo,
  CategoryItem,
  InventoryMember,
  InventoryRole,
  InventoryStoreData,
  InventoryWorkspace,
  MovementType,
  PermissionMap,
  ProductItem,
  ProductWarehouseStock,
  StockCountLine,
  StockCountRecord,
  StockMovement,
  SupplierItem,
  SyncStatus,
  WarehouseLocation,
} from '@/types/inventory';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface InventoryContextValue {
  // Store & Active Workspace
  store: InventoryStoreData;
  storeRevision: number;
  inventories: InventoryWorkspace[];
  activeInventoryId: string;
  activeInventory: InventoryWorkspace | null;
  selectInventory: (inventoryId: string) => void;
  inventorySwitcherOpen: boolean;
  setInventorySwitcherOpen: (open: boolean) => void;

  // Scoped Data for Active Inventory
  activeMembers: InventoryMember[];
  currentMembership: InventoryMember | null;
  categories: CategoryItem[];
  warehouses: WarehouseLocation[];
  suppliers: SupplierItem[];
  products: ProductItem[];
  warehouseStocks: ProductWarehouseStock[];
  getProductWarehouseStock: (productId: string, warehouseId: string) => number;
  getProductStockBreakdown: (productId: string) => Array<{
    warehouseId: string;
    warehouseName: string;
    warehouseCode: string;
    stockQty: number;
    binLocation?: string;
  }>;
  movements: StockMovement[];
  stockCounts: StockCountRecord[];

  // Inventory & Member Management (Multi-Vault + Invite + Granular Permissions)
  createInventory: (input: {
    name: string;
    code: string;
    description?: string;
    currency?: string;
    allowNegativeStock?: boolean;
    defaultMinStock?: number;
  }) => { ok: boolean; inventory?: InventoryWorkspace; error?: string };
  updateActiveInventory: (
    patch: Partial<Pick<InventoryWorkspace, 'name' | 'code' | 'description' | 'currency' | 'allowNegativeStock' | 'defaultMinStock'>>
  ) => void;
  deleteInventory: (inventoryId: string) => { ok: boolean; error?: string };
  inviteMember: (input: {
    username: string;
    displayName?: string;
    role: Exclude<InventoryRole, 'owner'>;
    permissions: PermissionMap;
  }) => { ok: boolean; error?: string };
  updateMemberPermissions: (
    memberId: string,
    patch: { role?: Exclude<InventoryRole, 'owner'>; permissions?: PermissionMap }
  ) => { ok: boolean; error?: string };
  removeMember: (memberId: string) => { ok: boolean; error?: string };

  // Catalog & Stock Operations
  saveProduct: (input: Omit<ProductItem, 'id' | 'inventoryId' | 'updatedAt'> & { id?: string }) => {
    ok: boolean;
    error?: string;
  };
  deleteProduct: (productId: string) => void;
  recordStockMovement: (input: {
    productId: string;
    type: MovementType;
    quantity: number;
    adjustDirection?: 'increase' | 'decrease';
    warehouseId?: string;
    toWarehouseId?: string;
    unitCost?: number;
    referenceNo?: string;
    note?: string;
    movementDate: string;
  }) => { ok: boolean; error?: string };
  commitStockCount: (input: {
    warehouseId?: string;
    countDate: string;
    note?: string;
    lines: StockCountLine[];
  }) => { ok: boolean; adjustedCount: number; error?: string };

  saveCategory: (input: Omit<CategoryItem, 'id' | 'inventoryId' | 'updatedAt'> & { id?: string }) => string | undefined;
  deleteCategory: (categoryId: string) => void;
  saveWarehouse: (input: Omit<WarehouseLocation, 'id' | 'inventoryId' | 'updatedAt'> & { id?: string }) => string | undefined;
  deleteWarehouse: (warehouseId: string) => void;
  saveSupplier: (input: Omit<SupplierItem, 'id' | 'inventoryId' | 'updatedAt'> & { id?: string }) => string | undefined;
  deleteSupplier: (supplierId: string) => void;

  // Backup / Restore
  exportBackupJson: () => string;
  importBackupJson: (raw: string) => { ok: boolean; error?: string };
  resetDemoData: () => void;

  // Auth, Sync, Theme & Toast
  isInitialized: boolean;
  authUser: AuthUserInfo | null;
  authLoading: boolean;
  localGuestMode: boolean;
  syncStatus: SyncStatus;
  enterLocalGuestMode: () => void;
  signIn: (username: string, password: string) => Promise<AuthActionResult>;
  signUp: (username: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  showToast: (message: string, variant?: ToastVariant) => void;
}

export const InventoryContext = createContext<InventoryContextValue | null>(null);

export function useInventory(): InventoryContextValue {
  const ctx = useContext(InventoryContext);
  if (!ctx) {
    throw new Error('useInventory must be used within InventoryProvider');
  }
  return ctx;
}
