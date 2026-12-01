import { RoleGuard } from '@/components/auth/RoleGuard';
import { MovementsView } from '@/views/movements/MovementsView';

export default function MovementsPage() {
  return (
    <RoleGuard tab="movements" showDeniedPage>
      <MovementsView />
    </RoleGuard>
  );
}
