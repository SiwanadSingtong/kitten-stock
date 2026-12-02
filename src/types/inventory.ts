export type NavTab =
  | 'overview'
  | 'products'
  | 'movements'
  | 'stock_count'
  | 'categories'
  | 'suppliers'
  | 'settings';

export type ViewMode = 'table' | 'grid';

export type PastelTone = 'sage' | 'slate' | 'ochre' | 'rose' | 'neutral';

export type CategoryColor = PastelTone | (string & {});

export type InventoryRole = 'owner' | 'manager' | 'staff' | 'viewer';

export type InventoryPermissionKey =
  | 'view_cost_price'
  | 'manage_products'
  | 'stock_in'
  | 'stock_out'
  | 'stock_adjust'
  | 'manage_categories'
  | 'manage_suppliers'
  | 'export_data'
  | 'manage_members'
  | 'manage_settings';

export type PermissionMap = Record<InventoryPermissionKey, boolean>;

export interface InventoryWorkspace {
  id: string;
  name: string;
  code: string;
  description?: string;
  ownerId: string;
  ownerUsername: string;
  currency: string;
  allowNegativeStock: boolean;
  defaultMinStock: number;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryMember {
  id: string;
  inventoryId: string;
  userId?: string;
  username: string;
  displayName?: string;
  role: InventoryRole;
  permissions: PermissionMap;
  status: 'active' | 'invited';
  invitedBy: string;
  joinedAt: string;
}

export interface CategoryItem {
  id: string;
  inventoryId: string;
  name: string;
  code: string;
  color: CategoryColor;
  description?: string;
  updatedAt: string;
}

export interface WarehouseLocation {
  id: string;
  inventoryId: string;
  name: string;
  code: string;
  address?: string;
  isDefault?: boolean;
  updatedAt: string;
}

export interface SupplierItem {
  id: string;
  inventoryId: string;
  name: string;
  contactName?: string;
  phone?: string;
  lineId?: string;
  email?: string;
  leadTimeDays?: number;
  notes?: string;
  updatedAt: string;
}

export type ProductStatus = 'active' | 'archived';

export interface ProductItem {
  id: string;
  inventoryId: string;
  sku: string;
  barcode?: string;
  name: string;
  categoryId?: string;
  warehouseId?: string;
  supplierId?: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  stockQty: number;
  minStock: number;
  binLocation?: string;
  imageUrl?: string;
  status: ProductStatus;
  notes?: string;
  updatedAt: string;
}

export interface ProductWarehouseStock {
  id: string;
  inventoryId: string;
  productId: string;
  warehouseId: string;
  stockQty: number;
  binLocation?: string;
  updatedAt: string;
}

export type MovementType = 'IN' | 'OUT' | 'ADJUST' | 'TRANSFER';

export interface StockMovement {
  id: string;
  inventoryId: string;
  productId: string;
  warehouseId?: string;
  toWarehouseId?: string;
  type: MovementType;
  quantityChange: number;
  beforeQty: number;
  afterQty: number;
  unitCost?: number;
  referenceNo?: string;
  note?: string;
  movementDate: string; // YYYY-MM-DD
  createdBy: string;
  createdAt: string;
}

export interface StockCountLine {
  productId: string;
  sku: string;
  productName: string;
  systemQty: number;
  countedQty: number;
  variance: number;
}

export interface StockCountRecord {
  id: string;
  inventoryId: string;
  warehouseId?: string;
  countDate: string; // YYYY-MM-DD
  note?: string;
  items: StockCountLine[];
  totalVarianceUnits: number;
  createdBy: string;
  createdAt: string;
}

export interface InventoryStoreData {
  inventories: InventoryWorkspace[];
  members: InventoryMember[];
  categories: CategoryItem[];
  warehouses: WarehouseLocation[];
  suppliers: SupplierItem[];
  products: ProductItem[];
  warehouseStocks: ProductWarehouseStock[];
  movements: StockMovement[];
  stockCounts: StockCountRecord[];
}

export interface AuthUserInfo {
  id: string;
  username: string;
  email?: string;
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';
