import { RoleGuard } from '@/components/auth/RoleGuard';
import { SuppliersView } from '@/views/suppliers/SuppliersView';

export default function SuppliersPage() {
  return (
    <RoleGuard tab="suppliers" showDeniedPage>
      <SuppliersView />
    </RoleGuard>
  );
}
