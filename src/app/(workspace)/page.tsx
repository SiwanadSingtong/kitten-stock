import { RoleGuard } from '@/components/auth/RoleGuard';
import { OverviewView } from '@/views/overview/OverviewView';

export default function OverviewPage() {
  return (
    <RoleGuard tab="overview" showDeniedPage>
      <OverviewView />
    </RoleGuard>
  );
}
