import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
const SUPABASE_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

export function isValidSupabaseKeyFormat(key: string): boolean {
  return key.startsWith('sb_publishable_') || (key.startsWith('eyJ') && key.length > 80);
}

export const isSupabaseKeyMalformed = Boolean(
  SUPABASE_ANON_KEY && !isValidSupabaseKeyFormat(SUPABASE_ANON_KEY)
);

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL && SUPABASE_ANON_KEY && isValidSupabaseKeyFormat(SUPABASE_ANON_KEY)
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

const SYNTHETIC_DOMAIN = 'stock.kitten.app';
export const PRODUCT_IMAGES_BUCKET = 'kitten-stock-images';

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUsernameOrEmail(raw: string): boolean {
  const cleaned = normalizeUsername(raw);
  if (!cleaned) return false;
  if (cleaned.includes('@')) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned);
  }
  return /^[a-z0-9._-]{3,32}$/.test(cleaned);
}

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'superuser',
  'sysadmin',
  'system',
  'support',
  'official',
  'null',
  'undefined',
  'anonymous',
]);

export function validateSignupUsername(raw: string): { ok: boolean; error?: string } {
  const cleaned = normalizeUsername(raw);
  if (!cleaned) {
    return { ok: false, error: 'กรุณาระบุ Username หรืออีเมล' };
  }
  if (!isValidUsernameOrEmail(cleaned)) {
    return {
      ok: false,
      error: 'Username ต้องเป็นตัวอักษรอังกฤษ ตัวเลข . _ - ความยาว 3–32 ตัวอักษร หรือรูปแบบอีเมล',
    };
  }
  const baseName = cleaned.includes('@') ? cleaned.split('@')[0] : cleaned;
  if (RESERVED_USERNAMES.has(baseName)) {
    return { ok: false, error: `ไม่อนุญาตให้ใช้ "${raw.trim()}" เนื่องจากเป็นชื่อสงวนของระบบ` };
  }
  return { ok: true };
}

export function usernameToSupabaseEmail(raw: string): string {
  const cleaned = normalizeUsername(raw);
  if (cleaned.includes('@')) return cleaned;
  return `${cleaned}@${SYNTHETIC_DOMAIN}`;
}

export function extractDisplayUsername(
  email?: string | null,
  metadata?: Record<string, unknown>
): string {
  const metaName = metadata?.username;
  if (typeof metaName === 'string' && metaName.trim()) {
    return metaName.trim();
  }
  if (!email) return 'user';
  if (email.endsWith(`@${SYNTHETIC_DOMAIN}`)) {
    return email.slice(0, -(SYNTHETIC_DOMAIN.length + 1));
  }
  return email;
}

export function translateAuthError(message?: string | null): string {
  const raw = (message || '').trim();
  const lower = raw.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง';
  }
  if (lower.includes('email not confirmed')) {
    return 'บัญชีนี้ยังไม่ได้ยืนยันอีเมล กรุณาตรวจสอบกล่องข้อความของคุณ';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'ชื่อผู้ใช้หรืออีเมลนี้ถูกสมัครใช้งานแล้ว';
  }
  if (lower.includes('password should be at least')) {
    return 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
  }
  if (lower.includes('unable to validate email') || lower.includes('invalid email')) {
    return 'รูปแบบชื่อผู้ใช้หรืออีเมลไม่ถูกต้อง';
  }
  if (lower.includes('rate limit') || lower.includes('for security purposes') || lower.includes('too many requests')) {
    return 'ทำรายการบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง';
  }
  if (lower.includes('user not found')) {
    return 'ไม่พบบัญชีผู้ใช้นี้ในระบบ';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ต';
  }
  return raw || 'เกิดข้อผิดพลาดในการยืนยันตัวตน กรุณาลองใหม่อีกครั้ง';
}
