import type { InviteCodeStatus, InviteExpiry } from '@/types/inventory';

export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';

/**
 * แปลงโค้ดเชิญให้เป็นรูปแบบ normalized (`KTN` + 8 ตัวอักษร Crockford Base32)
 * คืน `null` หากรหัสไม่ตรงรูปแบบ
 */
export function normalizeInviteCode(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/[\s-]+/g, '');
  if (/^KTN[ABCDEFGHJKMNPQRSTVWXYZ23456789]{8}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^[ABCDEFGHJKMNPQRSTVWXYZ23456789]{8}$/.test(cleaned)) {
    return `KTN${cleaned}`;
  }
  return null;
}

/**
 * จัดรูปแบบโค้ดเชิญสำหรับแสดงผลเป็น `KTN-XXXX-XXXX`
 */
export function formatInviteCode(code: string): string {
  const norm = normalizeInviteCode(code);
  if (!norm) return code.trim().toUpperCase();
  return `${norm.slice(0, 3)}-${norm.slice(3, 7)}-${norm.slice(7, 11)}`;
}

/**
 * จัดรูปแบบระหว่างพิมพ์ในช่องกรอก (`KTN-XXXX-XXXX`) โดยเติมขีดและแปลงเป็นตัวพิมพ์ใหญ่อัตโนมัติ
 */
export function formatInviteCodeInput(raw: string): string {
  const alnum = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 11);

  if (!alnum) return '';
  if (alnum.length <= 3) return alnum;
  if (alnum.length <= 7) return `${alnum.slice(0, 3)}-${alnum.slice(3)}`;
  return `${alnum.slice(0, 3)}-${alnum.slice(3, 7)}-${alnum.slice(7, 11)}`;
}

export function buildInviteLink(code: string): string {
  const formatted = formatInviteCode(code);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/join?code=${encodeURIComponent(formatted)}`;
}

export function getInviteCodeStatus(code: {
  revokedAt?: string;
  expiresAt?: string;
  maxUses?: number;
  useCount: number;
}): InviteCodeStatus {
  if (code.revokedAt) return 'revoked';
  if (code.expiresAt && new Date(code.expiresAt).getTime() <= Date.now()) {
    return 'expired';
  }
  if (typeof code.maxUses === 'number' && code.useCount >= code.maxUses) {
    return 'exhausted';
  }
  return 'active';
}

export function expiryToLabel(expiry: InviteExpiry | null): string {
  if (!expiry) return 'ไม่หมดอายุ';
  if (expiry.unit === 'minutes') return `${expiry.value} นาที`;
  if (expiry.unit === 'hours') return `${expiry.value} ชั่วโมง`;
  return `${expiry.value} วัน`;
}

export function formatRemainingTime(expiresAt?: string, nowMs = Date.now()): string {
  if (!expiresAt) return 'ไม่หมดอายุ';
  const targetMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(targetMs)) return 'ไม่หมดอายุ';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return 'หมดอายุแล้ว';

  const totalMinutes = Math.ceil(diffMs / 60_000);
  if (totalMinutes < 60) {
    return `เหลือ ${totalMinutes} นาที`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  if (totalHours < 24) {
    const remMins = totalMinutes % 60;
    return remMins > 0 && totalHours < 3
      ? `เหลือ ${totalHours} ชม. ${remMins} นาที`
      : `เหลือ ${totalHours} ชั่วโมง`;
  }
  const totalDays = Math.ceil(totalHours / 24);
  return `เหลือ ${totalDays} วัน`;
}
