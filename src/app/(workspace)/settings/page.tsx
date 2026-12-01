import { RoleGuard } from '@/components/auth/RoleGuard';
import { SettingsView } from '@/views/settings/SettingsView';

export default function SettingsPage() {
  return (
    <RoleGuard tab="settings" showDeniedPage>
      <SettingsView />
    </RoleGuard>
  );
}
