# KITTEN — Stock & Inventory Management (Next.js + Supabase)

ระบบจัดการสต็อกสินค้าและคลังสินค้าแบบแยกคลัง (Multi-Inventory) พร้อม Popup เลือกคลัง, การเชิญผู้ใช้อื่นเข้าร่วมคลัง และกำหนดบทบาท/สิทธิ์การแก้ไขรายข้อ พัฒนาด้วย **Next.js (App Router) + React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons + SWR + Zod + Supabase**

## สถาปัตยกรรม (Thin Route + Feature View Pattern)
- **Route Layer (`src/app/(workspace)/**/page.tsx`)**: เป็น Thin Route Wrapper ทำหน้าที่ครอบ `<RoleGuard tab="..." showDeniedPage>` และเรียก Render ตัว View เท่านั้น
- **View Layer (`src/views/**`)**: Pure UI & Feature View Components แยกตามโมดูลทั้ง 7 หน้า
- **Multi-Inventory & Granular RBAC**: แยกคลังสินค้าอิสระ มี Popup เลือกคลัง (`Ctrl + Shift + I` หรือคลิกแถบคลัง) และกำหนดสิทธิ์สมาชิกได้ละเอียดถึง 10 สิทธิ์ต่อคลัง

## คำสั่งเริ่มต้นใช้งาน

```bash
npm install
npm run dev          # เปิดใช้งานในเครื่อง (http://localhost:3000)
npm run typecheck    # ตรวจสอบ TypeScript (strict)
npm run lint         # ตรวจสอบโค้ดด้วย oxlint
npm run build        # Build โปรดักชัน (Next.js)
npm run db:push      # ยิง supabase/schema.sql ขึ้น Supabase โดยตรง (ต้องมี DATABASE_URL ใน .env)
```
