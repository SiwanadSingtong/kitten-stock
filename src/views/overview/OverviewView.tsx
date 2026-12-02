'use client';

import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  Loader2,
  Package,
  Plus,
  TrendingUp,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { EmptyState } from '@/components/ui/EmptyState';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { Modal } from '@/components/ui/Modal';
import { useInventory } from '@/context/InventoryContext';
import {
  formatCurrency,
  formatNumber,
  formatThaiDate,
  getCategoryBarColor,
  getProductStockHealth,
  getTodayDateString,
  MOVEMENT_TYPE_META,
  STOCK_HEALTH_META,
} from '@/lib/format';
import { canPerformAction, ROLE_META } from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';
import type { ProductItem } from '@/types/inventory';

export const OverviewView: React.FC = () => {
  const {
    activeInventory,
    activeMembers,
    currentMembership,
    setInventorySwitcherOpen,
    products,
    categories,
    movements,
    recordStockMovement,
    showToast,
  } = useInventory();

  const [quickInProduct, setQuickInProduct] = useState<ProductItem | null>(null);
  const [quickQty, setQuickQty] = useState('10');
  const [quickQtyError, setQuickQtyError] = useState('');
  const [quickRef, setQuickRef] = useState('');
  const quickInAction = useActionLoading();

  const canViewCost = canPerformAction(currentMembership, 'view_cost_price');

  const stats = useMemo(() => {
    let totalUnits = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const p of products) {
      if (p.status === 'archived') continue;
      totalUnits += p.stockQty;
      totalCostValue += p.stockQty * p.costPrice;
      totalRetailValue += p.stockQty * p.sellingPrice;
      const health = getProductStockHealth(p);
      if (health === 'low_stock') lowStockCount += 1;
      if (health === 'out_of_stock') outOfStockCount += 1;
    }

    return {
      activeSkuCount: products.filter((p) => p.status !== 'archived').length,
      totalUnits,
      totalCostValue,
      totalRetailValue,
      estimatedProfit: totalRetailValue - totalCostValue,
      lowStockCount,
      outOfStockCount,
    };
  }, [products]);

  const urgentProducts = useMemo(() => {
    return products
      .filter((p) => {
        const h = getProductStockHealth(p);
        return h === 'out_of_stock' || h === 'low_stock';
      })
      .sort((a, b) => a.stockQty - b.stockQty)
      .slice(0, 6);
  }, [products]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const key = p.categoryId || '__uncategorized';
      const val = p.stockQty * (canViewCost ? p.costPrice : p.sellingPrice);
      map.set(key, (map.get(key) || 0) + val);
    }
    const grandTotal = Array.from(map.values()).reduce((a, b) => a + b, 0) || 1;
    return categories
      .map((c) => {
        const value = map.get(c.id) || 0;
        return {
          ...c,
          value,
          pct: Math.round((value / grandTotal) * 100),
        };
      })
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [categories, products, canViewCost]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const recentMovements = movements.slice(0, 6);

  const handleQuickStockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInProduct) return;
    const qty = Number(quickQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setQuickQtyError('กรุณาระบุจำนวนรับเข้าที่มากกว่า 0');
      return;
    }
    setQuickQtyError('');
    await quickInAction.run(() => {
      const res = recordStockMovement({
        productId: quickInProduct.id,
        type: 'IN',
        quantity: qty,
        unitCost: quickInProduct.costPrice,
        referenceNo: quickRef || undefined,
        note: 'รับเติมสต็อกด่วนจากหน้าภาพรวม',
        movementDate: getTodayDateString(),
      });
      if (!res.ok) {
        showToast(res.error || 'ไม่สามารถบันทึกรายการได้', 'error');
        return;
      }
      setQuickInProduct(null);
      setQuickQty('10');
      setQuickQtyError('');
      setQuickRef('');
    });
  };

  const roleMeta = currentMembership ? ROLE_META[currentMembership.role] : null;

  return (
    <div className="space-y-6 animate-ks-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono-num text-[11px] uppercase tracking-wider text-(--text-muted)">
              {activeInventory?.code || 'INV'}
            </span>
            {roleMeta && <span className={`ks-badge ${roleMeta.badgeClass}`}>{roleMeta.label}</span>}
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight">
            {activeInventory?.name || 'ภาพรวมคลังสินค้า'}
          </h1>
          <p className="mt-0.5 text-xs text-(--text-secondary)">
            {activeInventory?.description || 'สรุปสถานะสต็อก สินค้าใกล้หมด และความเคลื่อนไหวล่าสุด'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setInventorySwitcherOpen(true)}
            className="ks-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Building2 size={14} />
            เลือกคลังสินค้า
          </button>
          <RoleGuard action="manage_members">
            <Link
              href="/settings"
              className="ks-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Users size={14} />
              สมาชิก ({activeMembers.length})
            </Link>
          </RoleGuard>
          <RoleGuard action="manage_products">
            <Link
              href="/products"
              className="ks-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus size={14} />
              จัดการสินค้า
            </Link>
          </RoleGuard>
        </div>
      </div>

      {/* Bento KPI Grid */}
      <div data-tour="overview-kpi" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0 }}
          className="ks-card ks-card-interactive p-4"
        >
          <div className="flex items-center justify-between text-xs text-(--text-secondary)">
            <span>{canViewCost ? 'มูลค่าสต็อกรวม (ราคาทุน)' : 'มูลค่าสต็อกรวม (ราคาขาย)'}</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-(--pastel-sage-bg) text-(--pastel-sage-text)">
              <TrendingUp size={14} />
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono-num tracking-tight">
            {formatCurrency(canViewCost ? stats.totalCostValue : stats.totalRetailValue)}
          </div>
          <div className="mt-1.5 text-[11px] text-(--text-muted) font-mono-num">
            {canViewCost
              ? `มูลค่าขายคาดการณ์ ${formatCurrency(stats.totalRetailValue)}`
              : 'ซ่อนข้อมูลราคาทุนตามสิทธิ์ของคุณ'}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.05 }}
          className="ks-card ks-card-interactive p-4"
        >
          <div className="flex items-center justify-between text-xs text-(--text-secondary)">
            <span>จำนวนสินค้าทั้งหมด</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-(--pastel-slate-bg) text-(--pastel-slate-text)">
              <Package size={14} />
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono-num tracking-tight">
            {formatNumber(stats.activeSkuCount)} <span className="text-sm font-normal text-(--text-muted)">SKU</span>
          </div>
          <div className="mt-1.5 text-[11px] text-(--text-muted) font-mono-num">
            คงเหลือรวม {formatNumber(stats.totalUnits)} หน่วย
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.1 }}
          className="ks-card ks-card-interactive p-4"
        >
          <div className="flex items-center justify-between text-xs text-(--text-secondary)">
            <span>แจ้งเตือนสต็อกต่ำ / หมด</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-(--pastel-ochre-bg) text-(--pastel-ochre-text)">
              <AlertTriangle size={14} />
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono-num tracking-tight">
            {formatNumber(stats.lowStockCount + stats.outOfStockCount)}
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-[11px]">
            <span className="ks-badge ks-badge-danger">หมด {stats.outOfStockCount}</span>
            <span className="ks-badge ks-badge-warning">ใกล้หมด {stats.lowStockCount}</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.15 }}
          className="ks-card ks-card-interactive p-4"
        >
          <div className="flex items-center justify-between text-xs text-(--text-secondary)">
            <span>รายการเคลื่อนไหวทั้งหมด</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-(--pastel-neutral-bg) text-(--pastel-neutral-text)">
              <ArrowLeftRight size={14} />
            </span>
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono-num tracking-tight">
            {formatNumber(movements.length)}
          </div>
          <div className="mt-1.5 text-[11px] text-(--text-muted)">
            {canViewCost
              ? `กำไรขั้นต้นคาดการณ์ ${formatCurrency(stats.estimatedProfit)}`
              : `สมาชิกในคลัง ${activeMembers.length} คน`}
          </div>
        </motion.div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        {/* Urgent Low-Stock Watchlist */}
        <div className="lg:col-span-3 ks-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">รายการสินค้าใกล้หมด &amp; สินค้าหมด</h2>
              <p className="text-xs text-(--text-muted)">
                รายการที่ยอดคงเหลือต่ำกว่าหรือเท่ากับจุดสั่งซื้อขั้นต่ำ (Reorder Point)
              </p>
            </div>
            <Link href="/suppliers" className="text-xs font-medium text-(--text-secondary) hover:text-(--text-primary)">
              ดูใบสั่งเติมของ →
            </Link>
          </div>

          {stats.activeSkuCount === 0 ? (
            <EmptyState
              variant="empty"
              compact
              title="ยังไม่มีรายการสินค้าในคลังนี้"
              description="เพิ่มสินค้าแรกเข้าคลังเพื่อเริ่มติดตามยอดคงเหลือและแจ้งเตือนสินค้าใกล้หมด"
              action={
                <RoleGuard action="manage_products">
                  <Link
                    href="/products"
                    className="ks-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus size={13} />
                    ไปเพิ่มสินค้า
                  </Link>
                </RoleGuard>
              }
            />
          ) : urgentProducts.length === 0 ? (
            <EmptyState
              variant="healthy"
              compact
              title="สต็อกสินค้าทุกรายการอยู่ในเกณฑ์ปกติ"
              description="ยังไม่มีรายการสินค้าที่ต่ำกว่าจุดสั่งซื้อขั้นต่ำในขณะนี้"
            />
          ) : (
            <div className="divide-y divide-(--border-hairline)">
              {urgentProducts.map((item) => {
                const health = STOCK_HEALTH_META[getProductStockHealth(item)];
                return (
                  <div
                    key={item.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium truncate">{item.name}</span>
                        <span className={`ks-badge ${health.badgeClass}`}>{health.label}</span>
                      </div>
                      <div className="mt-0.5 text-[11.5px] font-mono-num text-(--text-muted)">
                        {item.sku} · คงเหลือ {formatNumber(item.stockQty)} / ขั้นต่ำ{' '}
                        {formatNumber(item.minStock)} {item.unit}
                      </div>
                    </div>

                    <RoleGuard action="stock_in">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickInProduct(item);
                          setQuickQty(String(Math.max(item.minStock * 2 - item.stockQty, 5)));
                        }}
                        className="ks-btn-secondary px-2.5 py-1.5 text-xs shrink-0 inline-flex items-center gap-1"
                      >
                        <ArrowDownLeft size={13} />
                        รับเข้าด่วน
                      </button>
                    </RoleGuard>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Category Breakdown & Recent Movements */}
        <div className="lg:col-span-2 space-y-5">
          <div className="ks-card p-5 space-y-3.5">
            <h2 className="text-sm font-semibold">สัดส่วนมูลค่าตามหมวดหมู่</h2>
            {categoryBreakdown.length === 0 ? (
              <EmptyState
                variant="empty"
                compact
                title={
                  stats.activeSkuCount === 0
                    ? 'ยังไม่มีข้อมูลสินค้าในคลัง'
                    : 'ยังไม่มีมูลค่าสต็อกในหมวดหมู่'
                }
                description="เมื่อมีสินค้าและยอดคงเหลือ ระบบจะคำนวณสัดส่วนมูลค่าให้อัตโนมัติ"
              />
            ) : (
              <div className="space-y-3">
                {categoryBreakdown.map((cat) => {
                  const barColor = getCategoryBarColor(cat.color);
                  return (
                    <div key={cat.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium truncate">{cat.name}</span>
                        <span className="font-mono-num text-(--text-secondary)">
                          {formatCurrency(cat.value)} ({cat.pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-(--bg-active) overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(cat.pct, 3)}%` }}
                          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                          className="h-full rounded-full"
                          style={{ backgroundColor: barColor }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="ks-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">ความเคลื่อนไหวล่าสุด</h2>
              <Link href="/movements" className="text-xs text-(--text-secondary) hover:text-(--text-primary)">
                ดูทั้งหมด →
              </Link>
            </div>
            {recentMovements.length === 0 ? (
              <EmptyState
                variant="empty"
                compact
                title="ยังไม่มีประวัติความเคลื่อนไหวสต็อก"
                description="รายการรับเข้า เบิกออก ปรับยอด และโอนย้ายล่าสุดจะแสดงที่นี่"
              />
            ) : (
              <div className="divide-y divide-(--border-hairline)">
                {recentMovements.map((mov) => {
                  const prod = productMap.get(mov.productId);
                  const meta = MOVEMENT_TYPE_META[mov.type];
                  return (
                    <div key={mov.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">
                          {prod?.name || 'สินค้าที่ถูกลบ'}
                        </div>
                        <div className="text-[11px] text-(--text-muted) font-mono-num">
                          {formatThaiDate(mov.movementDate)} · @{mov.createdBy}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`ks-badge ${meta.badgeClass}`}>
                          {mov.quantityChange > 0 ? (
                            <ArrowDownLeft size={10} />
                          ) : (
                            <ArrowUpRight size={10} />
                          )}
                          {mov.quantityChange > 0 ? `+${mov.quantityChange}` : mov.quantityChange}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Stock IN Modal */}
      <Modal
        open={Boolean(quickInProduct)}
        onClose={() => setQuickInProduct(null)}
        title="รับสินค้าเข้าด่วน (Quick Stock IN)"
        subtitle={quickInProduct ? `${quickInProduct.sku} · ${quickInProduct.name}` : undefined}
      >
        <form onSubmit={handleQuickStockIn} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FormLabel required>จำนวนรับเข้า ({quickInProduct?.unit})</FormLabel>
              <input
                type="number"
                min={1}
                value={quickQty}
                onChange={(e) => {
                  setQuickQty(e.target.value);
                  if (quickQtyError) setQuickQtyError('');
                }}
                className="ks-input font-mono-num"
              />
              <FieldError message={quickQtyError} />
            </div>
            <div>
              <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                เลขที่อ้างอิง / PO
              </label>
              <input
                type="text"
                value={quickRef}
                onChange={(e) => setQuickRef(e.target.value)}
                placeholder="เช่น PO-2026-009"
                className="ks-input font-mono-num"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-(--border-hairline)">
            <button
              type="button"
              disabled={quickInAction.loading}
              onClick={() => setQuickInProduct(null)}
              className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={quickInAction.loading}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {quickInAction.loading && <Loader2 size={13} className="animate-spin" />}
              {quickInAction.loading ? 'กำลังบันทึก...' : 'ยืนยันรับเข้าสต็อก'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
