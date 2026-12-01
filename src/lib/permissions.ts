import type {
  InventoryMember,
  InventoryPermissionKey,
  InventoryRole,
  NavTab,
  PermissionMap,
} from '@/types/inventory';

export interface PermissionMeta {
  key: InventoryPermissionKey;
  label: string;
  description: string;
  group: 'stock' | 'catalog' | 'admin';
}

export const PERMISSION_CATALOG: PermissionMeta[] = [
  {
    key: 'view_cost_price',
    label: 'ดูราคาทุน & มูลค่าต้นทุน',
    description: 'มองเห็นราคาต้นทุนสินค้า มูลค่าสต็อกตามต้นทุน และกำไรคาดการณ์',
    group: 'stock',
  },
  {
    key: 'stock_in',
    label: 'รับสินค้าเข้าคลัง (Stock IN)',
    description: 'บันทึกรับสินค้าเข้า ซื้อเข้า หรือรับคืนเข้าสต็อก',
    group: 'stock',
  },
  {
    key: 'stock_out',
    label: 'เบิก / ขายสินค้าออก (Stock OUT)',
    description: 'บันทึกการตัดสต็อก ขายสินค้า หรือเบิกใช้งาน',
    group: 'stock',
  },
  {
    key: 'stock_adjust',
    label: 'ปรับยอด & ตรวจนับสต็อก',
    description: 'ทำรายการตรวจนับสต็อก (Stock Count) และปรับยอดคงเหลือ (ADJUST / TRANSFER)',
    group: 'stock',
  },
  {
    key: 'manage_products',
    label: 'เพิ่ม / แก้ไข / ลบสินค้า (SKU)',
    description: 'สร้างรายการสินค้าใหม่ แก้ไขรายละเอียด ราคา และจุดสั่งซื้อขั้นต่ำ',
    group: 'catalog',
  },
  {
    key: 'manage_categories',
    label: 'จัดการหมวดหมู่ & จุดจัดเก็บ',
    description: 'เพิ่ม แก้ไข หรือลบหมวดหมู่สินค้าและโซนจัดเก็บในคลัง',
    group: 'catalog',
  },
  {
    key: 'manage_suppliers',
    label: 'จัดการซัพพลายเออร์',
    description: 'เพิ่ม แก้ไขข้อมูลคู่ค้าและออกรายการสั่งเติมของ',
    group: 'catalog',
  },
  {
    key: 'export_data',
    label: 'ส่งออกข้อมูล (CSV / JSON)',
    description: 'ดาวน์โหลดไฟล์สรุปสต็อก ประวัติเคลื่อนไหว หรือสำรองข้อมูล',
    group: 'admin',
  },
  {
    key: 'manage_members',
    label: 'เชิญ & กำหนดสิทธิ์สมาชิก',
    description: 'เชิญผู้ใช้อื่นเข้ามาดู/จัดการคลัง และปรับสิทธิ์รายข้อของสมาชิก',
    group: 'admin',
  },
  {
    key: 'manage_settings',
    label: 'ตั้งค่าคลังสินค้า',
    description: 'แก้ไขชื่อคลัง นโยบายสต็อกติดลบ และนำเข้าข้อมูลสำรอง',
    group: 'admin',
  },
];

export const ROLE_META: Record<
  InventoryRole,
  { label: string; description: string; badgeClass: string }
> = {
  owner: {
    label: 'เจ้าของคลัง (Owner)',
    description: 'สิทธิ์เต็มทุกฟังก์ชัน รวมถึงเชิญสมาชิก กำหนดสิทธิ์ และลบคลัง',
    badgeClass: 'ks-badge-info',
  },
  manager: {
    label: 'ผู้จัดการคลัง (Manager)',
    description: 'จัดการสินค้า ตัดสต็อก ตรวจนับ ซัพพลายเออร์ และเชิญสมาชิกได้',
    badgeClass: 'ks-badge-positive',
  },
  staff: {
    label: 'พนักงานสต็อก (Staff)',
    description: 'รับเข้า-เบิกออก และตรวจนับสต็อก (ปรับสิทธิ์ย่อยเพิ่มหรือลดได้)',
    badgeClass: 'ks-badge-warning',
  },
  viewer: {
    label: 'ผู้ดูอย่างเดียว (Viewer)',
    description: 'เปิดดูรายการสต็อกและความเคลื่อนไหวได้เท่านั้น ไม่สามารถแก้ไข',
    badgeClass: 'ks-badge-neutral',
  },
};

export function getDefaultPermissionsForRole(role: InventoryRole): PermissionMap {
  if (role === 'owner') {
    return {
      view_cost_price: true,
      manage_products: true,
      stock_in: true,
      stock_out: true,
      stock_adjust: true,
      manage_categories: true,
      manage_suppliers: true,
      export_data: true,
      manage_members: true,
      manage_settings: true,
    };
  }
  if (role === 'manager') {
    return {
      view_cost_price: true,
      manage_products: true,
      stock_in: true,
      stock_out: true,
      stock_adjust: true,
      manage_categories: true,
      manage_suppliers: true,
      export_data: true,
      manage_members: true,
      manage_settings: false,
    };
  }
  if (role === 'staff') {
    return {
      view_cost_price: false,
      manage_products: false,
      stock_in: true,
      stock_out: true,
      stock_adjust: true,
      manage_categories: false,
      manage_suppliers: false,
      export_data: false,
      manage_members: false,
      manage_settings: false,
    };
  }
  return {
    view_cost_price: false,
    manage_products: false,
    stock_in: false,
    stock_out: false,
    stock_adjust: false,
    manage_categories: false,
    manage_suppliers: false,
    export_data: false,
    manage_members: false,
    manage_settings: false,
  };
}

export function canAccessTab(
  member: Pick<InventoryMember, 'role' | 'permissions'> | null,
  tab: NavTab
): boolean {
  if (!member) return false;
  if (member.role === 'owner') return true;
  switch (tab) {
    case 'overview':
    case 'products':
    case 'movements':
    case 'categories':
    case 'suppliers':
      return true;
    case 'stock_count':
      return member.permissions.stock_adjust || member.role === 'manager' || member.role === 'staff';
    case 'settings':
      return true; // Everyone can view their own role/access & theme; sensitive sections gated by action
    default:
      return true;
  }
}

export function canPerformAction(
  member: Pick<InventoryMember, 'role' | 'permissions'> | null,
  action: InventoryPermissionKey
): boolean {
  if (!member) return false;
  if (member.role === 'owner') return true;
  return Boolean(member.permissions[action]);
}

export function countEnabledPermissions(permissions: PermissionMap): number {
  return Object.values(permissions).filter(Boolean).length;
}
