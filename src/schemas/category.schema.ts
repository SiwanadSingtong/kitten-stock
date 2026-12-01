import { z } from 'zod';

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุชื่อหมวดหมู่')
    .max(80, 'ชื่อหมวดหมู่ยาวเกิน 80 ตัวอักษร'),
  code: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุรหัสหมวด')
    .max(16, 'รหัสหมวดยาวเกิน 16 ตัวอักษร'),
  color: z
    .string()
    .trim()
    .refine(
      (val) =>
        ['sage', 'slate', 'ochre', 'rose', 'neutral'].includes(val) ||
        /^#[0-9a-fA-F]{6}$/.test(val),
      'รูปแบบสีไม่ถูกต้อง'
    ),
  description: z.string().trim().max(240, 'คำอธิบายยาวเกิน 240 ตัวอักษร').optional(),
});

export const warehouseFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุชื่อโซน / จุดจัดเก็บ')
    .max(80, 'ชื่อจุดจัดเก็บยาวเกิน 80 ตัวอักษร'),
  code: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุรหัสจุดจัดเก็บ')
    .max(16, 'รหัสจุดจัดเก็บยาวเกิน 16 ตัวอักษร'),
  address: z.string().trim().max(240, 'รายละเอียดตำแหน่งยาวเกิน 240 ตัวอักษร').optional(),
  isDefault: z.boolean().optional(),
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;
export type WarehouseFormValues = z.infer<typeof warehouseFormSchema>;
