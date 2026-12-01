import { z } from 'zod';

export const supplierFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุชื่อซัพพลายเออร์ / ร้านค้าส่ง')
    .max(120, 'ชื่อซัพพลายเออร์ยาวเกิน 120 ตัวอักษร'),
  contactName: z.string().trim().max(80, 'ชื่อผู้ติดต่อยาวเกิน 80 ตัวอักษร').optional(),
  phone: z.string().trim().max(40, 'เบอร์โทรยาวเกิน 40 ตัวอักษร').optional(),
  lineId: z.string().trim().max(60, 'Line ID ยาวเกิน 60 ตัวอักษร').optional(),
  email: z
    .string()
    .trim()
    .refine((val) => !val || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), {
      message: 'รูปแบบอีเมลไม่ถูกต้อง',
    })
    .optional(),
  leadTimeDays: z
    .number({ message: 'กรุณาระบุระยะเวลาจัดส่งเป็นตัวเลข' })
    .int('ต้องเป็นจำนวนเต็ม')
    .min(0, 'ต้องไม่ติดลบ')
    .max(365, 'ระยะเวลาจัดส่งมากเกินไป')
    .optional(),
  notes: z.string().trim().max(400, 'หมายเหตุยาวเกิน 400 ตัวอักษร').optional(),
});

export type SupplierFormValues = z.infer<typeof supplierFormSchema>;
