# Kitten Stock — Project Architecture Rules

- **Tech Stack**: Next.js (App Router) + React 19 + TypeScript (`strict: true`) + Tailwind CSS v4 + Lucide Icons (`lucide-react`) + Supabase + SWR Smart Cache + Zod v4.
- **Thin Route + Feature View Pattern**:
  - `src/app/**/page.tsx` MUST remain a Thin Route Wrapper only (wrap `<RoleGuard tab="..." showDeniedPage>` and render the corresponding component from `src/views/**`). Never write UI markup, forms, or business logic inside `page.tsx`.
  - Place all screen-level UI & feature logic in `src/views/**`.
- **Design System**: Use Warm Monochrome (Light) and Soft Midnight Navy (Dark) semantic CSS variables in `src/index.css` (`--bg-canvas`, `--bg-surface`, `--border-hairline`, `--pastel-*`, `.ks-card`, `.ks-btn-*`, `.ks-badge-*`).
- **Multi-Inventory & RBAC**: All data queries and mutations are scoped to `activeInventoryId` and gated by `<RoleGuard tab="..." action="...">` using per-inventory roles and granular permission flags.
