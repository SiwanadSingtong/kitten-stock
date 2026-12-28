'use client';

import { CheckCircle2, ClipboardCheck, Loader2, Truck, Upload } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { DataTable } from '@/components/data-display/DataTable';
import { TablePagination } from '@/components/data-display/TablePagination';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { CardGridSkeleton } from '@/components/ui/LoadingState';
import { SearchInput } from '@/components/ui/SearchInput';
import { useInventory } from '@/context/InventoryContext';
import { formatNumber, formatThaiDate, getTodayDateString } from '@/lib/format';
import { getDefaultPageSize } from '@/lib/inventorySearchApi';
import type { StockCountImportSource } from '@/lib/stockCountImport';
import { useActionLoading } from '@/lib/useActionLoading';
import { StockCountImportModal } from '@/views/stock-count/StockCountImportModal';

export const StockCountView: React.FC = () => {
  const {
    activeInventory,
    activeInventoryId,
    isInitialized,
    authLoading,
    syncStatus,
    products,
    warehouses,
    warehouseStocks,
    suppliers,
    getProductWarehouseStock,
    stockCounts,
    commitStockCount,
    showToast,
  } = useInventory();
  const isInitialLoading =
    !isInitialized || authLoading || (syncStatus === 'syncing' && products.length === 0);

  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('all');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('all');
  const [query, setQuery] = useState<string>('');
  const [onlyChanged, setOnlyChanged] = useState<boolean>(false);
  const [countDate, setCountDate] = useState<string>(getTodayDateString());
  const [note, setNote] = useState<string>('');
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [userPageSize, setUserPageSize] = useState<number | null>(null);
  const [importModalOpen, setImportModalOpen] = useState<boolean>(false);
  const commitAction = useActionLoading();

  useEffect(() => {
    setSelectedWarehouseId('all');
    setSelectedSupplierId('all');
    setQuery('');
    setOnlyChanged(false);
    setCountedMap({});
    setCurrentPage(1);
    setUserPageSize(null);
  }, [activeInventoryId]);

  const supMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);
  const pwsByProductAndWh = useMemo(() => {
    const map = new Map<string, (typeof warehouseStocks)[number]>();
    for (const ws of warehouseStocks) {
      map.set(`${ws.productId}::${ws.warehouseId}`, ws);
    }
    return map;
  }, [warehouseStocks]);

  const selectedWarehouse = useMemo(
    () => warehouses.find((w) => w.id === selectedWarehouseId),
    [warehouses, selectedWarehouseId]
  );

  // Scoped to active inventory & selected warehouse (independent of search/supplier so entered counts survive filtering)
  const warehouseProducts = useMemo(() => {
    return products.filter((p) => {
      if (p.status === 'archived') return false;
      if (selectedWarehouseId === 'all') return true;
      return (
        pwsByProductAndWh.has(`${p.id}::${selectedWarehouseId}`) ||
        p.warehouseId === selectedWarehouseId
      );
    });
  }, [products, selectedWarehouseId, pwsByProductAndWh]);

  const allWarehouseLines = useMemo(() => {
    return warehouseProducts.map((p) => {
      const systemQty =
        selectedWarehouseId === 'all'
          ? p.stockQty
          : getProductWarehouseStock(p.id, selectedWarehouseId);
      const raw = countedMap[p.id];
      const parsed = raw === undefined || raw.trim() === '' ? systemQty : Number(raw);
      const countedQty = Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : systemQty;
      const whRow =
        selectedWarehouseId !== 'all'
          ? pwsByProductAndWh.get(`${p.id}::${selectedWarehouseId}`)
          : undefined;
      return {
        productId: p.id,
        sku: p.sku,
        productName: p.name,
        unit: p.unit,
        supplierId: p.supplierId,
        barcode: p.barcode,
        binLocation: whRow?.binLocation || p.binLocation,
        systemQty,
        countedQty,
        variance: countedQty - systemQty,
      };
    });
  }, [warehouseProducts, countedMap, selectedWarehouseId, getProductWarehouseStock, pwsByProductAndWh]);

  const baseFilteredLines = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allWarehouseLines.filter((line) => {
      if (selectedSupplierId === '__none' && line.supplierId) return false;
      if (
        selectedSupplierId !== 'all' &&
        selectedSupplierId !== '__none' &&
        line.supplierId !== selectedSupplierId
      ) {
        return false;
      }
      if (!q) return true;
      return (
        line.productName.toLowerCase().includes(q) ||
        line.sku.toLowerCase().includes(q) ||
        (line.barcode || '').toLowerCase().includes(q) ||
        (line.binLocation || '').toLowerCase().includes(q)
      );
    });
  }, [allWarehouseLines, selectedSupplierId, query]);

  const visibleLines = useMemo(
    () => (onlyChanged ? baseFilteredLines.filter((l) => l.variance !== 0) : baseFilteredLines),
    [baseFilteredLines, onlyChanged]
  );

  const effectivePageSize = userPageSize ?? getDefaultPageSize(visibleLines.length);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedWarehouseId, selectedSupplierId, query, onlyChanged, effectivePageSize]);

  const totalPages = Math.max(1, Math.ceil(visibleLines.length / effectivePageSize));
  const safePage = visibleLines.length === 0 ? 1 : Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * effectivePageSize;
  const pagedLines = useMemo(
    () => visibleLines.slice(pageStart, pageStart + effectivePageSize),
    [visibleLines, pageStart, effectivePageSize]
  );

  const changedCount = allWarehouseLines.filter((l) => l.variance !== 0).length;
  const filteredChangedCount = baseFilteredLines.filter((l) => l.variance !== 0).length;
  const totalVariance = allWarehouseLines.reduce((acc, l) => acc + l.variance, 0);
  const editedCount = Object.keys(countedMap).length;
  const hasActiveFilter =
    selectedWarehouseId !== 'all' ||
    selectedSupplierId !== 'all' ||
    query.trim().length > 0 ||
    onlyChanged;

  const handleApplyImportedCounts = (
    entries: Array<{ productId: string; countedQty: number }>,
    options: { replaceExisting: boolean; source: StockCountImportSource }
  ) => {
    setCountedMap((prev) => {
      const next = options.replaceExisting ? {} : { ...prev };
      for (const entry of entries) {
        next[entry.productId] = String(entry.countedQty);
      }
      return next;
    });
    setCurrentPage(1);
    const sourceLabel = options.source === 'clipboard' ? 'Clipboard' : 'Excel';
    showToast(
      `นำเข้ายอดนับจาก ${sourceLabel} ลงตารางแล้ว ${formatNumber(entries.length)} รายการ — ตรวจสอบแล้วกดยืนยันปรับยอดสต็อก`,
      'success'
    );
  };

  const handleCommit = async () => {
    // Commit every changed line in this warehouse plus currently visible lines so no edit is lost across filters
    const commitSet = new Map<string, (typeof allWarehouseLines)[number]>();
    for (const l of visibleLines) commitSet.set(l.productId, l);
    for (const l of allWarehouseLines) {
      if (l.variance !== 0) commitSet.set(l.productId, l);
    }
    const commitLines = Array.from(commitSet.values());

    if (commitLines.length === 0) {
      showToast('ไม่มีรายการสินค้าให้ตรวจนับ', 'warning');
      return;
    }
    await commitAction.run(() => {
      const res = commitStockCount({
        warehouseId: selectedWarehouseId === 'all' ? undefined : selectedWarehouseId,
        countDate,
        note: note || undefined,
        lines: commitLines.map(
          ({ productId, sku, productName, systemQty, countedQty, variance }) => ({
            productId,
            sku,
            productName,
            systemQty,
            countedQty,
            variance,
          })
        ),
      });
      if (res.ok) {
        setCountedMap({});
        setNote('');
        setOnlyChanged(false);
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
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={commitAction.loading || products.length === 0}
              onClick={() => setImportModalOpen(true)}
              className="ks-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Upload size={14} />
              นำเข้ายอดนับ
            </button>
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
                : `ยืนยันปรับยอดสต็อก (${formatNumber(changedCount)} รายการต่าง)`}
            </button>
          </div>
        </RoleGuard>
      </div>

      {/* Audit Setup & Filter Bar */}
      <div className="ks-card p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
              จุดจัดเก็บ
            </label>
            <select
              value={selectedWarehouseId}
              onChange={(e) => {
                setSelectedWarehouseId(e.target.value);
                setCountedMap({});
              }}
              aria-label="กรองตามจุดจัดเก็บ"
              className="ks-input text-xs sm:text-sm"
            >
              <option value="all">
                ทุกจุดจัดเก็บ — ยอดรวม ({products.filter((p) => p.status !== 'archived').length} SKU)
              </option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
              ซัพพลายเออร์
            </label>
            <select
              value={selectedSupplierId}
              onChange={(e) => setSelectedSupplierId(e.target.value)}
              aria-label="กรองตามซัพพลายเออร์"
              className="ks-input text-xs sm:text-sm"
            >
              <option value="all">ทุกซัพพลายเออร์ ({suppliers.length})</option>
              <option value="__none">— ไม่ระบุซัพพลายเออร์ —</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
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

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-(--border-hairline)">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="ค้นหาชื่อสินค้า, SKU, บาร์โค้ด หรือช่องวาง..."
            className="sm:max-w-sm flex-1"
          />

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setOnlyChanged(false)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                !onlyChanged
                  ? 'bg-(--text-primary) text-(--text-inverse)'
                  : 'bg-(--bg-subtle) text-(--text-secondary) hover:bg-(--bg-hover)'
              }`}
            >
              ทั้งหมด ({formatNumber(baseFilteredLines.length)})
            </button>
            <button
              type="button"
              onClick={() => setOnlyChanged(true)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                onlyChanged
                  ? 'bg-(--text-primary) text-(--text-inverse)'
                  : 'bg-(--bg-subtle) text-(--text-secondary) hover:bg-(--bg-hover)'
              }`}
            >
              เฉพาะที่ยอดต่าง ({formatNumber(filteredChangedCount)})
            </button>
            {editedCount > 0 && (
              <button
                type="button"
                onClick={() => setCountedMap({})}
                className="ks-btn-ghost px-2.5 py-1 text-xs text-(--text-muted) hover:text-(--pastel-rose-text)"
              >
                ล้างค่านับที่แก้ ({formatNumber(editedCount)})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Summary Banner */}
      <div className="grid grid-cols-3 gap-3">
        <div className="ks-card p-3.5">
          <div className="text-[11px] text-(--text-muted)">แสดงตามตัวกรอง</div>
          <div className="mt-1 text-lg font-semibold font-mono-num">
            {formatNumber(visibleLines.length)} SKU
          </div>
        </div>
        <div className="ks-card p-3.5">
          <div className="text-[11px] text-(--text-muted)">รายการที่ยอดไม่ตรง</div>
          <div className="mt-1 text-lg font-semibold font-mono-num">
            {formatNumber(changedCount)} รายการ
          </div>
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
            {totalVariance > 0 ? `+${formatNumber(totalVariance)}` : formatNumber(totalVariance)} หน่วย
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
      ) : visibleLines.length === 0 ? (
        hasActiveFilter ? (
          <EmptyState
            variant="no-results"
            title="ไม่พบสินค้าตามเงื่อนไขที่เลือก"
            description="ลองเปลี่ยนคำค้นหา จุดจัดเก็บ หรือซัพพลายเออร์ เพื่อดูรายการสินค้าที่ต้องการตรวจนับ"
            action={
              <button
                type="button"
                onClick={() => {
                  setSelectedWarehouseId('all');
                  setSelectedSupplierId('all');
                  setQuery('');
                  setOnlyChanged(false);
                }}
                className="ks-btn-secondary px-3.5 py-1.5 text-xs"
              >
                ล้างตัวกรองทั้งหมด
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
        <div className="space-y-3">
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
                  {pagedLines.map((line) => (
                    <tr key={line.productId} className="hover:bg-(--bg-subtle)">
                      <td className="px-4 py-3">
                        <div className="font-medium">{line.productName}</div>
                        <div className="text-[11px] font-mono-num text-(--text-muted)">
                          {line.sku}
                          {line.binLocation ? ` · ช่อง ${line.binLocation}` : ''}
                        </div>
                        {line.supplierId && supMap.get(line.supplierId) && (
                          <div className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] text-(--text-muted)">
                            <Truck size={10} className="shrink-0" />
                            <span className="truncate max-w-[220px]">
                              {supMap.get(line.supplierId)?.name}
                            </span>
                          </div>
                        )}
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
                            setCountedMap((prev) => ({
                              ...prev,
                              [line.productId]: e.target.value,
                            }))
                          }
                          aria-label={`ยอดนับจริงของ ${line.productName}`}
                          className="ks-input font-mono-num text-right w-24 inline-block py-1.5"
                        />
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num">
                        {line.variance === 0 ? (
                          <span className="ks-badge ks-badge-neutral">ตรงกัน</span>
                        ) : line.variance > 0 ? (
                          <span className="ks-badge ks-badge-positive">
                            +{formatNumber(line.variance)}
                          </span>
                        ) : (
                          <span className="ks-badge ks-badge-danger">
                            {formatNumber(line.variance)}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <TablePagination
            page={safePage}
            pageSize={effectivePageSize}
            total={visibleLines.length}
            onPageChange={setCurrentPage}
            onPageSizeChange={(nextSize) => {
              setUserPageSize(nextSize);
              setCurrentPage(1);
            }}
            itemLabel="SKU"
          />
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
                  {sc.totalVarianceUnits > 0
                    ? `+${formatNumber(sc.totalVarianceUnits)}`
                    : formatNumber(sc.totalVarianceUnits)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <StockCountImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        selectedWarehouseId={selectedWarehouseId}
        selectedWarehouseName={selectedWarehouse?.name}
        selectedSupplierId={selectedSupplierId}
        onApplyCounts={handleApplyImportedCounts}
      />
    </div>
  );
};
