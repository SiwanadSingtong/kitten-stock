import { z } from 'zod';

export const productFormSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุรหัสสินค้า (SKU)')
    .max(60, 'รหัส SKU ยาวเกิน 60 ตัวอักษร'),
  barcode: z.string().trim().max(64, 'บาร์โค้ดยาวเกิน 64 ตัวอักษร').optional(),
  name: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุชื่อสินค้า')
    .max(255, 'ชื่อสินค้ายาวเกิน 255 ตัวอักษร'),
  categoryId: z.string().trim().optional(),
  warehouseId: z.string().trim().optional(),
  supplierId: z.string().trim().optional(),
  unit: z.string().trim().min(1, 'กรุณาระบุหน่วยนับ').max(40, 'หน่วยนับยาวเกิน 40 ตัวอักษร'),
  costPrice: z
    .number({ message: 'กรุณาระบุราคาทุนเป็นตัวเลข' })
    .min(0, 'ราคาทุนต้องไม่ติดลบ')
    .optional()
    .default(0),
  sellingPrice: z
    .number({ message: 'กรุณาระบุราคาขายเป็นตัวเลข' })
    .min(0, 'ราคาขายต้องไม่ติดลบ')
    .optional()
    .default(0),
  stockQty: z
    .number({ message: 'กรุณาระบุยอดคงเหลือเป็นตัวเลข' })
    .int('จำนวนต้องเป็นจำนวนเต็ม'),
  minStock: z
    .number({ message: 'กรุณาระบุจุดสั่งซื้อขั้นต่ำเป็นตัวเลข' })
    .int('จำนวนต้องเป็นจำนวนเต็ม')
    .min(0, 'จุดสั่งซื้อขั้นต่ำต้องไม่ติดลบ')
    .optional()
    .default(0),
  binLocation: z.string().trim().max(150, 'ตำแหน่งเก็บยาวเกิน 150 ตัวอักษร').optional(),
  status: z.enum(['active', 'archived']).default('active'),
  notes: z.string().trim().max(1000, 'หมายเหตุยาวเกิน 1,000 ตัวอักษร').optional(),
});

export type ProductFormValues = z.infer<typeof productFormSchema>;
