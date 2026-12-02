# Kitten Stock — Project Architecture Rules

- **Tech Stack**: Next.js (App Router) + React 19 + TypeScript (`strict: true`) + Tailwind CSS v4 + Lucide Icons (`lucide-react`) + Supabase + SWR Smart Cache + Zod v4.
- **Thin Route + Feature View Pattern**:
  - `src/app/**/page.tsx` MUST remain a Thin Route Wrapper only (wrap `<RoleGuard tab="..." showDeniedPage>` and render the corresponding component from `src/views/**`). Never write UI markup, forms, or business logic inside `page.tsx`.
  - Place all screen-level UI & feature logic in `src/views/**`.
- **Design System**: Use Warm Monochrome (Light) and Soft Midnight Navy (Dark) semantic CSS variables in `src/index.css` (`--bg-canvas`, `--bg-surface`, `--border-hairline`, `--pastel-*`, `.ks-card`, `.ks-btn-*`, `.ks-badge-*`).
- **Multi-Inventory & RBAC**: All data queries and mutations are scoped to `activeInventoryId` and gated by `<RoleGuard tab="..." action="...">` using per-inventory roles and granular permission flags.
- **Empty State vs No-Results State Standard**: Always use `<EmptyState />` (`src/components/ui/EmptyState.tsx`) and strictly separate states across all views and widgets:
  - `variant="empty"`: When the underlying dataset is empty and **no search/filter is active** — display "ยังไม่มี..." (with a clear primary CTA to create the first item when permitted). NEVER show "ไม่พบ..." or "อยู่ในเกณฑ์ปกติ" when no records exist yet.
  - `variant="no-results"`: ONLY when a **search query or filter is active** and yields 0 matches — display "ไม่พบ...ตามเงื่อนไขที่ค้นหา" with a button to clear filters.
  - `variant="healthy"`: ONLY when the underlying dataset has records (`count > 0`) and zero items trigger an alert/warning (e.g., all active products are above reorder point).
