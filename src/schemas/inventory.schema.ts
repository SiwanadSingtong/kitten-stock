import { z } from 'zod';
import { isValidUsernameOrEmail } from '@/lib/supabase';

export const inventoryWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุชื่อคลังสินค้า')
    .max(80, 'ชื่อคลังยาวเกิน 80 ตัวอักษร'),
  code: z
    .string()
    .trim()
    .min(2, 'รหัสคลังต้องมีอย่างน้อย 2 ตัวอักษร')
    .max(20, 'รหัสคลังยาวเกิน 20 ตัวอักษร'),
  description: z.string().trim().max(240, 'คำอธิบายยาวเกิน 240 ตัวอักษร').optional(),
  currency: z.string().trim().min(1).max(10).default('THB'),
  allowNegativeStock: z.boolean().default(false),
  defaultMinStock: z
    .number({ message: 'กรุณาระบุจำนวนขั้นต่ำเป็นตัวเลข' })
    .int('ต้องเป็นจำนวนเต็ม')
    .min(0, 'ต้องไม่ติดลบ')
    .default(5),
});

export const permissionMapSchema = z.object({
  view_cost_price: z.boolean(),
  manage_products: z.boolean(),
  stock_in: z.boolean(),
  stock_out: z.boolean(),
  stock_adjust: z.boolean(),
  manage_categories: z.boolean(),
  manage_suppliers: z.boolean(),
  export_data: z.boolean(),
  manage_members: z.boolean(),
  manage_settings: z.boolean(),
});

export const inviteMemberSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุ Username หรืออีเมลของผู้ใช้ที่ต้องการเชิญ')
    .refine((val) => isValidUsernameOrEmail(val), {
      message: 'รูปแบบ Username หรืออีเมลไม่ถูกต้อง',
    }),
  displayName: z.string().trim().max(80, 'ชื่อแสดงยาวเกิน 80 ตัวอักษร').optional(),
  role: z.enum(['manager', 'staff', 'viewer']),
  permissions: permissionMapSchema,
});

export type InventoryWorkspaceFormValues = z.infer<typeof inventoryWorkspaceSchema>;
export type InviteMemberFormValues = z.infer<typeof inviteMemberSchema>;
