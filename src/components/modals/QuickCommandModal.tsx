'use client';

import {
  ArrowLeftRight,
  Building2,
  ClipboardCheck,
  LayoutDashboard,
  Package,
  Search,
  Settings,
  Tags,
  Truck,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { useInventory } from '@/context/InventoryContext';
import { formatNumber, getProductStockHealth, STOCK_HEALTH_META } from '@/lib/format';

interface QuickCommandModalProps {
  open: boolean;
  onClose: () => void;
}

const ROUTES = [
  { href: '/', label: 'ภาพรวมคลังสินค้า', icon: LayoutDashboard, hint: 'Alt+1' },
  { href: '/products', label: 'รายการสินค้า & SKU', icon: Package, hint: 'Alt+2' },
  { href: '/movements', label: 'รับเข้า - เบิกออก - ปรับยอด', icon: ArrowLeftRight, hint: 'Alt+3' },
  { href: '/stock-count', label: 'ตรวจนับสต็อก', icon: ClipboardCheck, hint: 'Alt+4' },
  { href: '/categories', label: 'หมวดหมู่ & จุดจัดเก็บ', icon: Tags, hint: 'Alt+5' },
  { href: '/suppliers', label: 'ซัพพลายเออร์ & สั่งเติมของ', icon: Truck, hint: 'Alt+6' },
  { href: '/settings', label: 'ตั้งค่า & สิทธิ์สมาชิกคลัง', icon: Settings, hint: '' },
];

export const QuickCommandModal: React.FC<QuickCommandModalProps> = ({ open, onClose }) => {
  const router = useRouter();
  const { products, activeInventory, setInventorySwitcherOpen } = useInventory();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const matchedProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products.slice(0, 5);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [products, query]);

  const matchedRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ROUTES;
    return ROUTES.filter((r) => r.label.toLowerCase().includes(q));
  }, [query]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="ค้นหาด่วนทั้งคลัง"
      subtitle={`คลังปัจจุบัน: ${activeInventory?.name || '-'}`}
      maxWidthClass="sm:max-w-xl"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 rounded-[6px] border border-(--border-strong) bg-(--bg-subtle) px-3 py-2">
          <Search size={15} className="text-(--text-muted)" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="พิมพ์ชื่อสินค้า, SKU, บาร์โค้ด หรือชื่อหน้า..."
            className="w-full bg-transparent text-sm outline-none text-(--text-primary) placeholder:text-(--text-muted)"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            setInventorySwitcherOpen(true);
          }}
          className="w-full flex items-center justify-between rounded-md border border-(--border-hairline) bg-(--bg-subtle) px-3 py-2 text-xs hover:border-(--border-strong) transition-colors"
        >
          <span className="inline-flex items-center gap-2 font-medium text-(--text-primary)">
            <Building2 size={14} />
            สลับคลังสินค้า / สร้างคลังใหม่
          </span>
          <span className="text-[11px] text-(--text-muted) font-mono-num">
            {activeInventory?.code}
          </span>
        </button>

        {matchedProducts.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-(--text-muted) px-1">
              สินค้าในคลัง ({matchedProducts.length})
            </div>
            {matchedProducts.map((p) => {
              const health = STOCK_HEALTH_META[getProductStockHealth(p)];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    router.push('/products');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left hover:bg-(--bg-hover) transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-(--text-primary) truncate">
                      {p.name}
                    </div>
                    <div className="text-[11px] font-mono-num text-(--text-muted)">
                      {p.sku}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono-num text-xs font-semibold">
                      {formatNumber(p.stockQty)} {p.unit}
                    </span>
                    <span className={`ks-badge ${health.badgeClass}`}>{health.label}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {query.trim().length > 0 && matchedProducts.length === 0 && matchedRoutes.length === 0 && (
          <EmptyState
            variant="no-results"
            compact
            title={`ไม่พบสินค้าหรือหน้าจอที่ตรงกับ "${query.trim()}"`}
            description="ลองค้นหาด้วยชื่อสินค้า, รหัส SKU, บาร์โค้ด หรือชื่อเมนูอื่น"
          />
        )}

        {matchedRoutes.length > 0 && (
          <div className="space-y-1 pt-2 border-t border-(--border-hairline)">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-(--text-muted) px-1">
              ทางลัดหน้าจอ
            </div>
            {matchedRoutes.map((route) => {
              const Icon = route.icon;
              return (
                <button
                  key={route.href}
                  type="button"
                  onClick={() => {
                    router.push(route.href);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-(--text-secondary) hover:bg-(--bg-hover) hover:text-(--text-primary) transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon size={15} />
                    {route.label}
                  </span>
                  {route.hint && <kbd className="ks-kbd">{route.hint}</kbd>}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};
