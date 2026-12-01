import { RoleGuard } from '@/components/auth/RoleGuard';
import { StockCountView } from '@/views/stock-count/StockCountView';

export default function StockCountPage() {
  return (
    <RoleGuard tab="stock_count" showDeniedPage>
      <StockCountView />
    </RoleGuard>
  );
}
