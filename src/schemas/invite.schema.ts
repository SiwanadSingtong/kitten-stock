import { z } from 'zod';
import { normalizeInviteCode } from '@/lib/inviteCode';
import { permissionMapSchema } from '@/schemas/inventory.schema';

function expiryToMinutes(value: number, unit: 'minutes' | 'hours' | 'days'): number {
  if (unit === 'minutes') return value;
  if (unit === 'hours') return value * 60;
  return value * 1440;
}

export const invitableRoleSchema = z.enum(['manager', 'staff', 'viewer']);

export const usernameInviteSchema = z.object({
  username: z
    .string()
    .trim()
    .transform((val) => val.replace(/^@+/, '').toLowerCase())
    .refine((val) => val.length > 0, {
      message: 'กรุณาระบุ Username ของผู้ใช้ที่ต้องการเชิญ',
    })
    .refine(
      (val) => /^[a-z0-9._-]{3,32}$/.test(val) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      {
        message: 'Username ต้องเป็น a-z, 0-9, ., _, - ความยาว 3–30 ตัวอักษร',
      }
    ),
  role: invitableRoleSchema,
  permissions: permissionMapSchema,
  message: z.string().trim().max(200, 'ข้อความแนบยาวเกิน 200 ตัวอักษร').optional(),
});

export const inviteExpirySchema = z
  .object({
    value: z
      .number({ message: 'กรุณาระบุจำนวนเวลาเป็นตัวเลข' })
      .int('ระยะเวลาต้องเป็นจำนวนเต็ม')
      .min(1, 'ต้องมีค่าอย่างน้อย 1'),
    unit: z.enum(['minutes', 'hours', 'days']),
  })
  .refine(
    ({ value, unit }) => {
      const mins = expiryToMinutes(value, unit);
      return mins >= 5 && mins <= 129_600;
    },
    {
      message: 'อายุโค้ดต้องอยู่ระหว่าง 5 นาที ถึง 90 วัน',
    }
  );

export const createInviteCodeSchema = z.object({
  role: invitableRoleSchema,
  permissions: permissionMapSchema,
  expiry: inviteExpirySchema.nullable(),
  maxUses: z
    .number({ message: 'กรุณาระบุจำนวนครั้งเป็นตัวเลข' })
    .int('จำนวนครั้งต้องเป็นจำนวนเต็ม')
    .min(1, 'จำนวนครั้งต้องอย่างน้อย 1 ครั้ง')
    .max(500, 'จำนวนครั้งสูงสุด 500 ครั้ง')
    .nullable(),
  requireApproval: z.boolean(),
  label: z.string().trim().max(60, 'ชื่อเรียกโค้ดยาวเกิน 60 ตัวอักษร').optional(),
});

export const updateInviteCodeSchema = z.object({
  label: z.string().trim().max(60, 'ชื่อเรียกโค้ดยาวเกิน 60 ตัวอักษร').optional(),
  expiry: inviteExpirySchema.nullable().optional(),
  maxUses: z
    .number({ message: 'กรุณาระบุจำนวนครั้งเป็นตัวเลข' })
    .int('จำนวนครั้งต้องเป็นจำนวนเต็ม')
    .min(1, 'จำนวนครั้งต้องอย่างน้อย 1 ครั้ง')
    .max(500, 'จำนวนครั้งสูงสุด 500 ครั้ง')
    .nullable()
    .optional(),
  requireApproval: z.boolean().optional(),
});

export const redeemCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'กรุณากรอกโค้ดเชิญ')
    .transform((val) => normalizeInviteCode(val) ?? '')
    .refine((val) => /^KTN[ABCDEFGHJKMNPQRSTVWXYZ23456789]{8}$/.test(val), {
      message: 'รูปแบบโค้ดเชิญไม่ถูกต้อง (ตัวอย่าง: KTN-7QX4-M2PA)',
    }),
});

export type UsernameInviteFormValues = z.infer<typeof usernameInviteSchema>;
export type CreateInviteCodeFormValues = z.infer<typeof createInviteCodeSchema>;
export type UpdateInviteCodeFormValues = z.infer<typeof updateInviteCodeSchema>;
export type RedeemCodeFormValues = z.infer<typeof redeemCodeSchema>;
