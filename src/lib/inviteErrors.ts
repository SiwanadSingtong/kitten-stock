export interface InviteErrorVars {
  username?: string;
  retryAfterSeconds?: number;
  self?: boolean;
}

export function translateInviteError(
  code?: string | null,
  vars?: InviteErrorVars
): string {
  const cleanUser = vars?.username ? vars.username.replace(/^@+/, '') : '';

  switch (code) {
    case 'UNAUTHORIZED':
      return 'กรุณาเข้าสู่ระบบก่อนใช้งาน';
    case 'FORBIDDEN':
      return 'คุณไม่มีสิทธิ์เชิญสมาชิกในคลังนี้';
    case 'USER_NOT_FOUND':
      return cleanUser
        ? `ไม่พบผู้ใช้ @${cleanUser} ในระบบ`
        : 'ไม่พบผู้ใช้ที่ระบุในระบบ';
    case 'CANNOT_INVITE_SELF':
      return 'ไม่สามารถเชิญตัวเองได้';
    case 'ALREADY_MEMBER':
      if (vars?.self || !cleanUser) {
        return 'คุณเป็นสมาชิกคลังนี้อยู่แล้ว';
      }
      return `@${cleanUser} เป็นสมาชิกคลังนี้อยู่แล้ว`;
    case 'ALREADY_INVITED':
      return cleanUser
        ? `มีคำเชิญที่รอ @${cleanUser} ตอบรับอยู่แล้ว`
        : 'มีคำเชิญที่รอผู้ใช้นี้ตอบรับอยู่แล้ว';
    case 'PERMISSION_CEILING':
      return 'ไม่สามารถมอบสิทธิ์ที่คุณเองไม่มีได้';
    case 'ROLE_NOT_ALLOWED':
      return 'คุณไม่สามารถเชิญในบทบาทนี้ได้';
    case 'CODE_LIMIT_REACHED':
      return 'คลังนี้มีโค้ดเชิญที่ใช้งานอยู่ครบ 20 โค้ดแล้ว กรุณายกเลิกโค้ดเก่าก่อน';
    case 'INVALID_FORMAT':
      return 'รูปแบบโค้ดเชิญไม่ถูกต้อง';
    case 'CODE_NOT_FOUND':
      return 'ไม่พบโค้ดเชิญนี้';
    case 'CODE_EXPIRED':
      return 'โค้ดเชิญนี้หมดอายุแล้ว';
    case 'CODE_EXHAUSTED':
      return 'โค้ดเชิญนี้ถูกใช้ครบจำนวนแล้ว';
    case 'CODE_REVOKED':
      return 'โค้ดเชิญนี้ถูกยกเลิกแล้ว';
    case 'ALREADY_REQUESTED':
      return 'คุณส่งคำขอเข้าคลังนี้แล้ว กรุณารอผู้จัดการอนุมัติ';
    case 'INVITATION_EXPIRED':
      return 'คำเชิญนี้หมดอายุแล้ว';
    case 'INVITATION_NOT_PENDING':
      return 'คำเชิญนี้ถูกตอบหรือยกเลิกไปแล้ว';
    case 'RATE_LIMITED': {
      const mins = Math.max(1, Math.ceil((vars?.retryAfterSeconds ?? 60) / 60));
      return `กรอกโค้ดผิดหลายครั้งเกินไป กรุณาลองใหม่ใน ${mins} นาที`;
    }
    default:
      return code || 'เกิดข้อผิดพลาดในการดำเนินการ กรุณาลองใหม่อีกครั้ง';
  }
}
