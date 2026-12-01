import { RoleGuard } from '@/components/auth/RoleGuard';
import { ProductsView } from '@/views/products/ProductsView';

export default function ProductsPage() {
  return (
    <RoleGuard tab="products" showDeniedPage>
      <ProductsView />
    </RoleGuard>
  );
}
