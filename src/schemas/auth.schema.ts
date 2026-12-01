import { z } from 'zod';
import { validateSignupUsername } from '@/lib/supabase';

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'กรุณาระบุ Username หรืออีเมล'),
  password: z.string().min(1, 'กรุณาระบุรหัสผ่าน'),
});

export const signupSchema = z
  .object({
    username: z
      .string()
      .trim()
      .superRefine((val, ctx) => {
        const res = validateSignupUsername(val);
        if (!res.ok) {
          ctx.addIssue({
            code: 'custom',
            message: res.error || 'Username ไม่ถูกต้อง',
          });
        }
      }),
    password: z
      .string()
      .min(1, 'กรุณาระบุรหัสผ่าน')
      .min(6, 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร'),
    confirmPassword: z.string().min(1, 'กรุณายืนยันรหัสผ่านอีกครั้ง'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'รหัสผ่านทั้งสองช่องไม่ตรงกัน',
  });

export type LoginFormValues = z.infer<typeof loginSchema>;
export type SignupFormValues = z.infer<typeof signupSchema>;
