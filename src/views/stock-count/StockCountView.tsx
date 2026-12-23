'use client';

import { CheckCircle2, ClipboardCheck, Loader2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { DataTable } from '@/components/data-display/DataTable';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { CardGridSkeleton } from '@/components/ui/LoadingState';
import { useInventory } from '@/context/InventoryContext';
import { formatNumber, formatThaiDate, getTodayDateString } from '@/lib/format';
import { useActionLoading } from '@/lib/useActionLoading';

export const StockCountView: React.FC = () => {
  const {
    activeInventory,
    isInitialized,
    authLoading,
    syncStatus,
    products,
    warehouses,
    warehouseStocks,
    getProductWarehouseStock,
    stockCounts,
    commitStockCount,
    showToast,
  } = useInventory();
  const isInitialLoading =
    !isInitialized || authLoading || (syncStatus === 'syncing' && products.length === 0);

  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('all');
  const [countDate, setCountDate] = useState<string>(getTodayDateString());
  const [note, setNote] = useState<string>('');
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});
  const commitAction = useActionLoading();

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.id === selectedWarehouseId),
    [warehouses, selectedWarehouseId]
  );

  const targetProducts = useMemo(() => {
    return products.filter((p) => {
      if (p.status === 'archived') return false;
      if (selectedWarehouseId === 'all') return true;
      const hasStockRow = warehouseStocks.some(
        (ws) => ws.productId === p.id && ws.warehouseId === selectedWarehouseId
      );
      return hasStockRow || p.warehouseId === selectedWarehouseId;
    });
  }, [products, selectedWarehouseId, warehouseStocks]);

  const lines = useMemo(() => {
    return targetProducts.map((p) => {
      const systemQty =
        selectedWarehouseId === 'all'
          ? p.stockQty
          : getProductWarehouseStock(p.id, selectedWarehouseId);
      const raw = countedMap[p.id];
      const parsed = raw === undefined || raw.trim() === '' ? systemQty : Number(raw);
      const countedQty = Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : systemQty;
      return {
        productId: p.id,
        sku: p.sku,
        productName: p.name,
        unit: p.unit,
        systemQty,
        countedQty,
        variance: countedQty - systemQty,
      };
    });
  }, [targetProducts, countedMap, selectedWarehouseId, getProductWarehouseStock]);

  const changedCount = lines.filter((l) => l.variance !== 0).length;
  const totalVariance = lines.reduce((acc, l) => acc + l.variance, 0);

  const handleCommit = async () => {
    if (lines.length === 0) {
      showToast('ไม่มีรายการสินค้าให้ตรวจนับ', 'warning');
      return;
    }
    await commitAction.run(() => {
      const res = commitStockCount({
        warehouseId: selectedWarehouseId === 'all' ? undefined : selectedWarehouseId,
        countDate,
        note: note || undefined,
        lines: lines.map(({ productId, sku, productName, systemQty, countedQty, variance }) => ({
          productId,
          sku,
          productName,
          systemQty,
          countedQty,
          variance,
        })),
      });
      if (res.ok) {
        setCountedMap({});
        setNote('');
      }
    });
  };

  return (
    <div className="space-y-6 animate-ks-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">ตรวจนับสต็อก (Stock Count)</h1>
          <p className="text-xs text-(--text-secondary) mt-0.5">
            กรอกยอดนับจริงหน้างานเทียบยอดในระบบของคลัง {activeInventory?.name} เพื่อปรับยอดอัตโนมัติ
          </p>
        </div>

        <RoleGuard action="stock_adjust">
          <button
            type="button"
            disabled={commitAction.loading}
            onClick={() => void handleCommit()}
            className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {commitAction.loading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <CheckCircle2 size={14} />
            )}
            {commitAction.loading
              ? 'กำลังบันทึกผลตรวจนับ...'
              : `ยืนยันปรับยอดสต็อก (${changedCount} รายการต่าง)`}
          </button>
        </RoleGuard>
      </div>

      {/* Audit Setup Bar */}
      <div className="ks-card p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
            เลือกจุดจัดเก็บ
          </label>
          <select
            value={selectedWarehouseId}
            onChange={(e) => {
              setSelectedWarehouseId(e.target.value);
              setCountedMap({});
            }}
            className="ks-input text-xs sm:text-sm"
          >
            <option value="all">ทุกจุดจัดเก็บ — ยอดรวม ({products.filter((p) => p.status !== 'archived').length} SKU)</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.code})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
            วันที่ตรวจนับ
          </label>
          <DatePicker value={countDate} onChange={setCountDate} />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
            หมายเหตุรอบตรวจนับ
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="เช่น ตรวจนับประจำสัปดาห์"
            className="ks-input"
          />
        </div>
      </div>

      {/* Summary Banner */}
      <div className="grid grid-cols-3 gap-3">
        <div className="ks-card p-3.5">
          <div className="text-[11px] text-(--text-muted)">รายการที่ตรวจนับ</div>
          <div className="mt-1 text-lg font-semibold font-mono-num">{lines.length} SKU</div>
        </div>
        <div className="ks-card p-3.5">
          <div className="text-[11px] text-(--text-muted)">รายการที่ยอดไม่ตรง</div>
          <div className="mt-1 text-lg font-semibold font-mono-num">{changedCount} รายการ</div>
        </div>
        <div className="ks-card p-3.5">
          <div className="text-[11px] text-(--text-muted)">ผลต่างสุทธิ</div>
          <div
            className={`mt-1 text-lg font-semibold font-mono-num ${
              totalVariance > 0
                ? 'text-(--pastel-sage-text)'
                : totalVariance < 0
                ? 'text-(--pastel-rose-text)'
                : ''
            }`}
          >
            {totalVariance > 0 ? `+${totalVariance}` : totalVariance} หน่วย
          </div>
        </div>
      </div>

      {/* Counting Table / Loading / Empty State */}
      {isInitialLoading ? (
        <>
          <DataTable
            headers={[
              { label: 'สินค้า / SKU' },
              {
                label: selectedWarehouse
                  ? `ยอดในระบบ (${selectedWarehouse.code})`
                  : 'ยอดรวมในระบบ',
                align: 'right',
              },
              { label: 'ยอดนับจริง', align: 'right' },
              { label: 'ผลต่าง (Variance)', align: 'right' },
            ]}
            loading
            loadingMessage="กำลังโหลดรายการสำหรับตรวจนับ..."
            skeletonRows={6}
          />
          <CardGridSkeleton
            count={4}
            columnsClass="grid-cols-1 gap-2.5"
            mobileOnly
            message="กำลังโหลดรายการสำหรับตรวจนับ..."
          />
        </>
      ) : lines.length === 0 ? (
        selectedWarehouseId !== 'all' ? (
          <EmptyState
            variant="no-results"
            title="ไม่พบสินค้าในจุดจัดเก็บที่เลือก"
            description='ลองเปลี่ยนเป็น "ทุกจุดจัดเก็บ" หรือรับสินค้าเข้าจุดจัดเก็บนี้ก่อนเริ่มตรวจนับ'
            action={
              <button
                type="button"
                onClick={() => {
                  setSelectedWarehouseId('all');
                  setCountedMap({});
                }}
                className="ks-btn-secondary px-3.5 py-1.5 text-xs"
              >
                แสดงทุกจุดจัดเก็บ
              </button>
            }
          />
        ) : (
          <EmptyState
            variant="empty"
            title="ยังไม่มีรายการสินค้าสำหรับตรวจนับ"
            description="เพิ่มสินค้าเข้าคลังก่อนเริ่มรอบการตรวจนับสต็อกจริง"
          />
        )
      ) : (
        <div className="ks-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-(--border-hairline) bg-(--bg-subtle) text-[11px] uppercase tracking-wider text-(--text-muted)">
                  <th className="py-2.5 px-4 font-semibold">สินค้า / SKU</th>
                  <th className="py-2.5 px-3 font-semibold text-right">
                    {selectedWarehouse ? `ยอดในระบบ (${selectedWarehouse.code})` : 'ยอดรวมในระบบ'}
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right">ยอดนับจริง</th>
                  <th className="py-2.5 px-4 font-semibold text-right">ผลต่าง (Variance)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--border-hairline) text-sm">
                {lines.map((line) => (
                  <tr key={line.productId} className="hover:bg-(--bg-subtle)">
                    <td className="px-4 py-3">
                      <div className="font-medium">{line.productName}</div>
                      <div className="text-[11px] font-mono-num text-(--text-muted)">
                        {line.sku}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num text-(--text-secondary)">
                      {formatNumber(line.systemQty)} {line.unit}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <input
                        type="number"
                        min={0}
                        value={countedMap[line.productId] ?? String(line.systemQty)}
                        onChange={(e) =>
                          setCountedMap((prev) => ({ ...prev, [line.productId]: e.target.value }))
                        }
                        aria-label={`ยอดนับจริงของ ${line.productName}`}
                        className="ks-input font-mono-num text-right w-24 inline-block py-1.5"
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {line.variance === 0 ? (
                        <span className="ks-badge ks-badge-neutral">ตรงกัน</span>
                      ) : line.variance > 0 ? (
                        <span className="ks-badge ks-badge-positive">+{line.variance}</span>
                      ) : (
                        <span className="ks-badge ks-badge-danger">{line.variance}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit History */}
      {stockCounts.length > 0 && (
        <div className="ks-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ClipboardCheck size={16} />
            ประวัติการตรวจนับล่าสุด ({stockCounts.length})
          </div>
          <div className="divide-y divide-(--border-hairline) text-xs">
            {stockCounts.slice(0, 6).map((sc) => (
              <div key={sc.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono-num font-semibold">{formatThaiDate(sc.countDate)}</span>
                  <span className="text-(--text-muted)"> · @{sc.createdBy}</span>
                  {sc.note && <span className="text-(--text-secondary)"> — {sc.note}</span>}
                </div>
                <span className="font-mono-num ks-badge ks-badge-info">
                  ตรวจ {sc.items.length} SKU · ผลต่าง{' '}
                  {sc.totalVarianceUnits > 0 ? `+${sc.totalVarianceUnits}` : sc.totalVarianceUnits}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
