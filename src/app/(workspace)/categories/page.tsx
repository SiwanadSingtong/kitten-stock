import { RoleGuard } from '@/components/auth/RoleGuard';
import { CategoriesView } from '@/views/categories/CategoriesView';

export default function CategoriesPage() {
  return (
    <RoleGuard tab="categories" showDeniedPage>
      <CategoriesView />
    </RoleGuard>
  );
}
