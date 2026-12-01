import { z } from 'zod';

export const movementFormSchema = z.object({
  productId: z.string().trim().min(1, 'กรุณาเลือกสินค้า'),
  type: z.enum(['IN', 'OUT', 'ADJUST', 'TRANSFER']),
  quantity: z
    .number({ message: 'กรุณาระบุจำนวนเป็นตัวเลข' })
    .int('จำนวนต้องเป็นจำนวนเต็ม')
    .min(1, 'จำนวนต้องมากกว่า 0'),
  adjustDirection: z.enum(['increase', 'decrease']).optional(),
  warehouseId: z.string().trim().optional(),
  toWarehouseId: z.string().trim().optional(),
  unitCost: z
    .number({ message: 'กรุณาระบุต้นทุนต่อหน่วยเป็นตัวเลข' })
    .min(0, 'ต้นทุนต้องไม่ติดลบ')
    .optional(),
  referenceNo: z.string().trim().max(80, 'เลขที่อ้างอิงยาวเกิน 80 ตัวอักษร').optional(),
  note: z.string().trim().max(400, 'หมายเหตุยาวเกิน 400 ตัวอักษร').optional(),
  movementDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'กรุณาเลือกวันที่ทำรายการให้ถูกต้อง'),
});

export type MovementFormValues = z.infer<typeof movementFormSchema>;
