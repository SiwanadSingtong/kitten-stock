'use client';

import { createContext, useContext } from 'react';
import type {
  AuthUserInfo,
  CategoryItem,
  InvitableRole,
  InvitableUser,
  InventoryInvitation,
  InventoryInviteCode,
  InventoryMember,
  InventoryStoreData,
  InventoryWorkspace,
  InviteCodePreview,
  InviteCodeRedemption,
  InviteExpiry,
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

export interface InviteActionResult {
  ok: boolean;
  error?: string;
  errorCode?: string;
  inventoryId?: string;
}

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface BulkImportProgress {
  phase: 'suppliers' | 'warehouses' | 'products' | 'stocks';
  done: number;
  total: number;
}

export interface ProductWarehouseAllocationInput {
  warehouseId: string;
  stockQty: number;
  binLocation?: string;
}

export interface BulkImportStockUpdateInput {
  sku: string;
  productId?: string;
  warehouseId?: string;
  warehouseTempKey?: string;
  binLocation?: string;
  countedQty: number;
}

export interface BulkImportProductsInput {
  newSuppliers: Array<{ tempKey: string; name: string }>;
  newWarehouses?: Array<{ tempKey: string; name: string; code: string }>;
  toCreate: Array<{
    payload: Omit<ProductItem, 'id' | 'inventoryId' | 'updatedAt'>;
    supplierTempKey?: string;
    warehouseTempKey?: string;
  }>;
  toUpdate: Array<{
    productId: string;
    patch: Partial<
      Pick<ProductItem, 'name' | 'unit' | 'binLocation' | 'supplierId' | 'warehouseId' | 'notes'>
    >;
    supplierTempKey?: string;
    warehouseTempKey?: string;
  }>;
  stockUpdates?: BulkImportStockUpdateInput[];
  recordMovements?: boolean;
  onProgress?: (progress: BulkImportProgress) => void;
}

export interface BulkImportProductsResult {
  ok: boolean;
  createdCount: number;
  updatedCount: number;
  stockUpdatedCount: number;
  createdSuppliersCount: number;
  createdWarehousesCount: number;
  createdWarehouseNames?: string[];
  schemaOutdated?: boolean;
  error?: string;
}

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
  activeInvitations: InventoryInvitation[];
  activeInviteCodes: InventoryInviteCode[];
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
    previousStockQty?: number;
    stockUpdatedAt?: string;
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
  updateMemberPermissions: (
    memberId: string,
    patch: { role?: InvitableRole; permissions?: PermissionMap }
  ) => Promise<InviteActionResult>;
  removeMember: (memberId: string) => { ok: boolean; error?: string };

  // Invitation System (Inviter & Invitee)
  canUseInvites: boolean;
  myPendingInvitations: InventoryInvitation[];
  pendingJoinCode: string | null;
  setPendingJoinCode: (code: string | null) => void;
  searchInvitableUsers: (query: string) => Promise<InvitableUser[]>;
  inviteMemberByUsername: (input: {
    username: string;
    role: InvitableRole;
    permissions: PermissionMap;
    message?: string;
    expiresInDays?: number;
  }) => Promise<InviteActionResult>;
  revokeInvitation: (invitationId: string) => Promise<InviteActionResult>;
  createInviteCode: (input: {
    role: InvitableRole;
    permissions: PermissionMap;
    expiry: InviteExpiry | null;
    maxUses: number | null;
    requireApproval: boolean;
    label?: string;
  }) => Promise<{ ok: boolean; code?: InventoryInviteCode; error?: string }>;
  updateInviteCode: (
    codeId: string,
    patch: {
      label?: string;
      expiry?: InviteExpiry | null;
      maxUses?: number | null;
      requireApproval?: boolean;
    }
  ) => Promise<InviteActionResult>;
  revokeInviteCode: (codeId: string) => Promise<InviteActionResult>;
  listInviteCodeRedemptions: (codeId: string) => Promise<{
    ok: boolean;
    redemptions?: InviteCodeRedemption[];
    error?: string;
  }>;
  reviewJoinRequest: (invitationId: string, approve: boolean) => Promise<InviteActionResult>;
  refreshMyPendingInvitations: () => Promise<void>;
  respondInvitation: (invitationId: string, accept: boolean) => Promise<InviteActionResult>;
  previewInviteCode: (code: string) => Promise<{
    ok: boolean;
    preview?: InviteCodePreview;
    error?: string;
    errorCode?: string;
  }>;
  redeemInviteCode: (code: string) => Promise<{
    ok: boolean;
    result?: 'joined' | 'pending_approval';
    inventoryId?: string;
    inventoryName?: string;
    error?: string;
    errorCode?: string;
  }>;

  // Catalog & Stock Operations
  saveProduct: (
    input: Omit<ProductItem, 'id' | 'inventoryId' | 'updatedAt'> & {
      id?: string;
      warehouseAllocations?: ProductWarehouseAllocationInput[];
    }
  ) => {
    ok: boolean;
    error?: string;
  };
  assignProductWarehouseStock: (input: {
    productId: string;
    warehouseId: string;
    stockQty: number;
    binLocation?: string;
    note?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  bulkImportProducts: (input: BulkImportProductsInput) => Promise<BulkImportProductsResult>;
  deleteProduct: (productId: string) => void;
  deleteProducts: (
    productIds: string[]
  ) => Promise<{ ok: boolean; deletedCount: number; error?: string }>;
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
  bulkCreateWarehouses: (
    items: Array<{ name: string; code: string }>
  ) => Promise<{ ok: boolean; created: WarehouseLocation[]; error?: string }>;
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
