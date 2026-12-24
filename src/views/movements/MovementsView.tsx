'use client';

import { Download, Loader2, Plus } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { DataTable } from '@/components/data-display/DataTable';
import { TablePagination } from '@/components/data-display/TablePagination';
import { DatePicker } from '@/components/ui/DatePicker';
import { EmptyState } from '@/components/ui/EmptyState';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { CardGridSkeleton, LoadingNotice } from '@/components/ui/LoadingState';
import { Modal } from '@/components/ui/Modal';
import { QuickAddSelect } from '@/components/ui/QuickAddSelect';
import { SearchInput } from '@/components/ui/SearchInput';
import { useInventory } from '@/context/InventoryContext';
import {
  downloadCsv,
  formatNumber,
  formatThaiDate,
  getTodayDateString,
  MOVEMENT_TYPE_META,
} from '@/lib/format';
import { getDefaultPageSize } from '@/lib/inventorySearchApi';
import { canPerformAction } from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';
import { useHotkeyN } from '@/lib/useHotkeyN';
import { useInventorySearch } from '@/lib/useInventorySearch';
import { type FieldErrors, movementFormSchema, validateWithSchema } from '@/schemas';
import type { MovementType, StockMovement } from '@/types/inventory';

const TYPE_TABS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'IN', label: 'รับเข้า (IN)' },
  { id: 'OUT', label: 'เบิกออก (OUT)' },
  { id: 'ADJUST', label: 'ปรับยอด (ADJUST)' },
  { id: 'TRANSFER', label: 'โอนย้าย (TRANSFER)' },
];

export const MovementsView: React.FC = () => {
  const {
    activeInventory,
    activeInventoryId,
    currentMembership,
    isInitialized,
    authLoading,
    syncStatus,
    products,
    warehouses,
    movements: allMovements,
    getProductWarehouseStock,
    saveWarehouse,
    recordStockMovement,
    showToast,
  } = useInventory();

  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [userPageSize, setUserPageSize] = useState<number | null>(null);
  const saveAction = useActionLoading();

  const effectivePageSize = userPageSize ?? getDefaultPageSize(allMovements.length);

  const {
    items,
    total,
    totalPages,
    page: serverPage,
    hasData,
    isLoading,
  } = useInventorySearch<StockMovement>({
    scope: 'movements',
    query,
    type: filterType,
    fromDate,
    toDate,
    page: currentPage,
    limit: effectivePageSize,
  });

  const isInitialLoading =
    !isInitialized || authLoading || (!hasData && isLoading) || (syncStatus === 'syncing' && total === 0 && allMovements.length === 0);
  const isRefreshing = !isInitialLoading && (isLoading || syncStatus === 'syncing');

  useEffect(() => {
    setUserPageSize(null);
    setCurrentPage(1);
  }, [activeInventoryId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [query, filterType, fromDate, toDate, effectivePageSize]);

  const safePage = total === 0 ? 1 : Math.min(serverPage, totalPages);

  const canIn = canPerformAction(currentMembership, 'stock_in');
  const canOut = canPerformAction(currentMembership, 'stock_out');
  const canAdjust = canPerformAction(currentMembership, 'stock_adjust');
  const canAnyMovement = canIn || canOut || canAdjust;

  const [modalOpen, setModalOpen] = useState(false);
  const [productId, setProductId] = useState('');
  const [type, setType] = useState<MovementType>('IN');
  const [quantity, setQuantity] = useState('1');
  const [adjustDirection, setAdjustDirection] = useState<'increase' | 'decrease'>('increase');
  const [warehouseId, setWarehouseId] = useState('');
  const [toWarehouseId, setToWarehouseId] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');
  const [movementDate, setMovementDate] = useState(getTodayDateString());
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const whMap = useMemo(() => new Map(warehouses.map((w) => [w.id, w])), [warehouses]);

  const pickDefaultWarehouse = useCallback(
    (prodId: string) => {
      const prod = products.find((p) => p.id === prodId);
      if (prod?.warehouseId) return prod.warehouseId;
      return warehouses.find((w) => w.isDefault)?.id || warehouses[0]?.id || '';
    },
    [products, warehouses]
  );

  const openCreateModal = useCallback(() => {
    if (!canAnyMovement) return;
    const firstProdId = products[0]?.id || '';
    const defaultFromWh = pickDefaultWarehouse(firstProdId);
    const defaultToWh = warehouses.find((w) => w.id !== defaultFromWh)?.id || '';
    setProductId(firstProdId);
    setType(canIn ? 'IN' : canOut ? 'OUT' : 'ADJUST');
    setQuantity('1');
    setAdjustDirection('increase');
    setWarehouseId(defaultFromWh);
    setToWarehouseId(defaultToWh);
    setUnitCost('');
    setReferenceNo('');
    setNote('');
    setMovementDate(getTodayDateString());
    setFieldErrors({});
    setModalOpen(true);
  }, [canAnyMovement, canIn, canOut, pickDefaultWarehouse, products, warehouses]);

  useHotkeyN(!modalOpen && canAnyMovement, openCreateModal);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateWithSchema(movementFormSchema, {
      productId,
      type,
      quantity: quantity.trim() === '' ? 0 : Number(quantity),
      adjustDirection,
      warehouseId: warehouseId || undefined,
      toWarehouseId: type === 'TRANSFER' ? toWarehouseId : undefined,
      unitCost: unitCost.trim() !== '' ? Number(unitCost) : undefined,
      referenceNo: referenceNo || undefined,
      note: note || undefined,
      movementDate,
    });
    if (!res.ok) {
      setFieldErrors(res.fieldErrors);
      return;
    }

    if (type === 'TRANSFER') {
      if (!warehouseId || !toWarehouseId) {
        setFieldErrors({ toWarehouseId: 'กรุณาเลือกจุดจัดเก็บต้นทางและปลายทาง' });
        return;
      }
      if (warehouseId === toWarehouseId) {
        setFieldErrors({ toWarehouseId: 'จุดจัดเก็บต้นทางและปลายทางต้องไม่ซ้ำกัน' });
        return;
      }
    }

    await saveAction.run(() => {
      const result = recordStockMovement(res.data);
      if (!result.ok) {
        showToast(result.error || 'บันทึกรายการไม่สำเร็จ', 'error');
        return;
      }
      setModalOpen(false);
    });
  };

  const handleExportCsv = () => {
    const q = query.trim().toLowerCase();
    const exportList = allMovements.filter((m) => {
      if (filterType !== 'all' && m.type !== filterType) return false;
      if (fromDate && m.movementDate < fromDate) return false;
      if (toDate && m.movementDate > toDate) return false;
      if (!q) return true;
      const prod = productMap.get(m.productId);
      return (
        (prod?.name || '').toLowerCase().includes(q) ||
        (prod?.sku || '').toLowerCase().includes(q) ||
        (m.referenceNo || '').toLowerCase().includes(q) ||
        (m.note || '').toLowerCase().includes(q) ||
        m.createdBy.toLowerCase().includes(q)
      );
    });
    const headers = ['วันที่', 'ประเภท', 'SKU', 'สินค้า', 'เปลี่ยน', 'ก่อน', 'หลัง', 'อ้างอิง', 'หมายเหตุ', 'ผู้บันทึก'];
    const rows = exportList.map((m) => {
      const prod = productMap.get(m.productId);
      return [
        m.movementDate,
        m.type,
        prod?.sku || '-',
        prod?.name || '-',
        m.quantityChange,
        m.beforeQty,
        m.afterQty,
        m.referenceNo || '',
        m.note || '',
        m.createdBy,
      ];
    });
    downloadCsv(`kitten-stock-movements-${getTodayDateString()}.csv`, headers, rows);
    showToast(`ส่งออกไฟล์ CSV ประวัติเคลื่อนไหวแล้ว (${formatNumber(exportList.length)} รายการ)`);
  };

  return (
    <div className="space-y-5 animate-ks-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">รับเข้า - เบิกออก - ปรับยอด</h1>
          <p className="text-xs text-(--text-secondary) mt-0.5">
            สมุดบัญชีความเคลื่อนไหวสต็อกคลัง {activeInventory?.name} (
            {isInitialLoading ? 'กำลังโหลด...' : `${formatNumber(total)} รายการ`})
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <RoleGuard action="export_data">
            <button
              type="button"
              onClick={handleExportCsv}
              className="ks-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Download size={14} />
              ส่งออก CSV
            </button>
          </RoleGuard>
          {canAnyMovement && (
            <button
              type="button"
              onClick={openCreateModal}
              title="บันทึกรายการ (คีย์ลัด N)"
              aria-keyshortcuts="n"
              className="ks-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus size={14} />
              บันทึกรายการ
              <kbd className="ks-kbd ml-1 hidden sm:inline-flex" aria-hidden="true">
                N
              </kbd>
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="ks-card p-3.5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
          <SearchInput
            value={query}
            onChange={setQuery}
            isLoading={isLoading}
            placeholder="ค้นหาชื่อสินค้า, SKU, เลขบิล หรือผู้บันทึก..."
            className="md:col-span-2"
          />
          <DatePicker value={fromDate} onChange={setFromDate} placeholder="ตั้งแต่วันที่" allowClear />
          <DatePicker value={toDate} onChange={setToDate} placeholder="ถึงวันที่" allowClear />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {TYPE_TABS.map((t) => {
            const active = filterType === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterType(t.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  active
                    ? 'bg-(--text-primary) text-(--text-inverse)'
                    : 'bg-(--bg-subtle) text-(--text-secondary) hover:bg-(--bg-hover)'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {isInitialLoading ? (
        <>
          <DataTable
            headers={[
              { label: 'วันที่' },
              { label: 'ประเภท' },
              { label: 'สินค้า / SKU' },
              { label: 'เปลี่ยนแปลง', align: 'right' },
              { label: 'ยอดก่อน → หลัง', align: 'right' },
              { label: 'อ้างอิง & ผู้บันทึก' },
            ]}
            loading
            loadingMessage="กำลังโหลดประวัติความเคลื่อนไหว..."
            skeletonRows={6}
          />
          <CardGridSkeleton
            count={4}
            columnsClass="grid-cols-1 gap-2.5"
            mobileOnly
            message="กำลังโหลดประวัติความเคลื่อนไหว..."
          />
        </>
      ) : items.length === 0 ? (
        query.trim().length > 0 || filterType !== 'all' || Boolean(fromDate) || Boolean(toDate) ? (
          <EmptyState
            variant="no-results"
            title="ไม่พบประวัติความเคลื่อนไหวตามเงื่อนไขที่ค้นหา"
            description="ลองเปลี่ยนคำค้นหา ประเภทรายการ หรือช่วงวันที่เพื่อดูข้อมูลทั้งหมด"
            action={
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setFilterType('all');
                  setFromDate('');
                  setToDate('');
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
            title="ยังไม่มีประวัติความเคลื่อนไหวสต็อก"
            description="เมื่อมีการรับเข้า เบิกออก ปรับยอด หรือโอนย้ายสินค้า ประวัติทั้งหมดจะแสดงที่นี่"
            action={
              canAnyMovement && products.length > 0 ? (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="ks-btn-primary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Plus size={14} />
                  บันทึกรายการแรก
                </button>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          <DataTable
            headers={[
              { label: 'วันที่' },
              { label: 'ประเภท' },
              { label: 'สินค้า / SKU' },
              { label: 'เปลี่ยนแปลง', align: 'right' },
              { label: 'ยอดก่อน → หลัง', align: 'right' },
              { label: 'อ้างอิง & ผู้บันทึก' },
            ]}
            isRefreshing={isRefreshing}
            loadingMessage="กำลังอัปเดตประวัติความเคลื่อนไหว..."
          >
            {items.map((mov) => {
              const prod = productMap.get(mov.productId);
              const meta = MOVEMENT_TYPE_META[mov.type];
              const srcWh = mov.warehouseId ? whMap.get(mov.warehouseId)?.name : undefined;
              const destWh = mov.toWarehouseId ? whMap.get(mov.toWarehouseId)?.name : undefined;
              return (
                <tr key={mov.id} className="hover:bg-(--bg-subtle) transition-colors">
                  <td className="px-4 py-3 font-mono-num text-xs whitespace-nowrap">
                    {formatThaiDate(mov.movementDate)}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`ks-badge ${meta.badgeClass}`}>{meta.shortLabel}</span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-sm">{prod?.name || 'สินค้าที่ถูกลบ'}</div>
                    <div className="text-[11px] text-(--text-muted) font-mono-num">
                      {prod?.sku || '-'}
                      {mov.type === 'TRANSFER' && destWh
                        ? ` · ${srcWh || 'ไม่ระบุ'} → ${destWh}`
                        : srcWh
                        ? ` · ${srcWh}`
                        : ''}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num font-semibold">
                    {mov.type === 'TRANSFER' ? (
                      <span className="text-(--pastel-slate-text)">
                        ⇄ {formatNumber(Math.abs(mov.quantityChange))}
                      </span>
                    ) : (
                      <span
                        className={
                          mov.quantityChange > 0
                            ? 'text-(--pastel-sage-text)'
                            : mov.quantityChange < 0
                            ? 'text-(--pastel-rose-text)'
                            : 'text-(--text-secondary)'
                        }
                      >
                        {mov.quantityChange > 0 ? `+${mov.quantityChange}` : mov.quantityChange}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-xs text-(--text-secondary)">
                    {formatNumber(mov.beforeQty)} →{' '}
                    <span className="font-semibold text-(--text-primary)">
                      {formatNumber(mov.afterQty)}
                    </span>
                    {mov.type === 'TRANSFER' && (
                      <div className="text-[10px] text-(--text-muted)">ยอดต้นทาง</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-mono-num text-(--text-primary)">
                      {mov.referenceNo || '-'}
                    </div>
                    <div className="text-[11px] text-(--text-muted) truncate max-w-50">
                      @{mov.createdBy}
                      {mov.note ? ` · ${mov.note}` : ''}
                    </div>
                  </td>
                </tr>
              );
            })}
          </DataTable>

          {isRefreshing && (
            <div className="md:hidden">
              <LoadingNotice message="กำลังอัปเดตประวัติความเคลื่อนไหว..." />
            </div>
          )}
          <div className={`grid md:hidden grid-cols-1 gap-2.5 transition-opacity duration-150 ${isRefreshing ? 'opacity-70' : 'opacity-100'}`}>
            {items.map((mov) => {
              const prod = productMap.get(mov.productId);
              const meta = MOVEMENT_TYPE_META[mov.type];
              return (
                <div key={mov.id} className="ks-card p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`ks-badge ${meta.badgeClass}`}>{meta.label}</span>
                    <span className="font-mono-num text-[11px] text-(--text-muted)">
                      {formatThaiDate(mov.movementDate)}
                    </span>
                  </div>
                  <div className="text-sm font-medium">{prod?.name || 'สินค้าที่ถูกลบ'}</div>
                  <div className="flex items-center justify-between text-xs font-mono-num pt-1 border-t border-(--border-hairline)">
                    <span>
                      {formatNumber(mov.beforeQty)} → {formatNumber(mov.afterQty)}
                    </span>
                    <span className="font-semibold">
                      {mov.quantityChange > 0 ? `+${mov.quantityChange}` : mov.quantityChange}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <TablePagination
            page={safePage}
            pageSize={effectivePageSize}
            total={total}
            onPageChange={setCurrentPage}
            onPageSizeChange={(nextSize) => {
              setUserPageSize(nextSize);
              setCurrentPage(1);
            }}
            isLoading={isRefreshing}
            itemLabel="รายการ"
          />
        </>
      )}

      {/* Record Movement Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="บันทึกรายการเคลื่อนไหวสต็อก"
        subtitle={`คลัง: ${activeInventory?.name}`}
        maxWidthClass="sm:max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Section 1: Type & Product */}
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
              ประเภทและสินค้า
            </div>
            <div>
              <FormLabel required>ประเภทรายการ</FormLabel>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'IN', label: 'รับเข้า', allowed: canIn },
                    { id: 'OUT', label: 'เบิกออก', allowed: canOut },
                    { id: 'ADJUST', label: 'ปรับยอด', allowed: canAdjust },
                    { id: 'TRANSFER', label: 'โอนจุดเก็บ', allowed: canAdjust },
                  ] as const
                )
                  .filter((opt) => opt.allowed)
                  .map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setType(opt.id)}
                      className={`py-2 px-2 rounded-md border text-xs font-medium transition-colors ${
                        type === opt.id
                          ? 'border-(--text-primary) bg-(--text-primary) text-(--text-inverse)'
                          : 'border-(--border-hairline) bg-(--bg-subtle) text-(--text-secondary)'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
              </div>
            </div>

            <div>
              <FormLabel required>เลือกสินค้า</FormLabel>
              <select
                value={productId}
                onChange={(e) => {
                  const nextProdId = e.target.value;
                  setProductId(nextProdId);
                  const nextWh = pickDefaultWarehouse(nextProdId);
                  setWarehouseId(nextWh);
                  if (toWarehouseId === nextWh) {
                    setToWarehouseId(warehouses.find((w) => w.id !== nextWh)?.id || '');
                  }
                }}
                className="ks-input text-xs sm:text-sm"
              >
                <option value="">— เลือกสินค้า —</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.sku}] {p.name} (รวม {p.stockQty} {p.unit})
                  </option>
                ))}
              </select>
              <FieldError message={fieldErrors.productId} />
            </div>

            {warehouses.length > 0 && (
              <div className={`grid grid-cols-1 ${type === 'TRANSFER' ? 'sm:grid-cols-2' : ''} gap-3`}>
                <div>
                  <FormLabel required={type === 'TRANSFER'}>
                    {type === 'TRANSFER' ? 'จุดจัดเก็บต้นทาง' : 'จุดจัดเก็บ'}
                  </FormLabel>
                  <select
                    value={warehouseId}
                    onChange={(e) => {
                      const nextFrom = e.target.value;
                      setWarehouseId(nextFrom);
                      if (type === 'TRANSFER' && toWarehouseId === nextFrom) {
                        setToWarehouseId(warehouses.find((w) => w.id !== nextFrom)?.id || '');
                      }
                    }}
                    className="ks-input text-xs sm:text-sm"
                  >
                    <option value="">— ไม่ระบุจุดจัดเก็บ —</option>
                    {warehouses.map((w) => {
                      const whQty = productId ? getProductWarehouseStock(productId, w.id) : 0;
                      const prodUnit = productMap.get(productId)?.unit || '';
                      return (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.code})
                          {productId ? ` — คงเหลือ ${formatNumber(whQty)} ${prodUnit}` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {type === 'TRANSFER' && (
                  <div>
                    <FormLabel required>จุดจัดเก็บปลายทาง</FormLabel>
                    <QuickAddSelect
                      value={toWarehouseId}
                      onChange={setToWarehouseId}
                      options={warehouses
                        .filter((w) => w.id !== warehouseId)
                        .map((w) => {
                          const whQty = productId ? getProductWarehouseStock(productId, w.id) : 0;
                          const prodUnit = productMap.get(productId)?.unit || '';
                          return {
                            value: w.id,
                            label: `${w.name} (${w.code})${productId ? ` — มี ${formatNumber(whQty)} ${prodUnit}` : ''}`,
                          };
                        })}
                      placeholder="— เลือกจุดจัดเก็บปลายทาง —"
                      quickAddLabel="＋ เพิ่มจุดจัดเก็บด่วน..."
                      quickAddPlaceholder="ชื่อจุดจัดเก็บใหม่..."
                      canQuickAdd={canPerformAction(currentMembership, 'manage_categories')}
                      onQuickAdd={(quickName) =>
                        saveWarehouse({
                          name: quickName,
                          code: `WH-${Math.floor(10 + Math.random() * 90)}`,
                        })
                      }
                    />
                    <FieldError message={fieldErrors.toWarehouseId} />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Quantity & Date */}
          <div className="space-y-3 pt-4 border-t border-(--border-hairline)">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
              จำนวนและวันที่
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <FormLabel required>จำนวน</FormLabel>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="ระบุจำนวน"
                  className="ks-input font-mono-num"
                />
                <FieldError message={fieldErrors.quantity} />
              </div>

              <div>
                <FormLabel required>วันที่ทำรายการ</FormLabel>
                <DatePicker value={movementDate} onChange={setMovementDate} />
                <FieldError message={fieldErrors.movementDate} />
              </div>
            </div>

            {type === 'ADJUST' && (
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  ทิศทางการปรับยอด
                </label>
                <select
                  value={adjustDirection}
                  onChange={(e) => setAdjustDirection(e.target.value as 'increase' | 'decrease')}
                  className="ks-input text-xs sm:text-sm"
                >
                  <option value="increase">ปรับเพิ่ม (+)</option>
                  <option value="decrease">ปรับลด (-)</option>
                </select>
              </div>
            )}
          </div>

          {/* Section 3: Reference & Note */}
          <div className="space-y-3 pt-4 border-t border-(--border-hairline)">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
              ข้อมูลอ้างอิงและหมายเหตุ
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  เลขที่อ้างอิง (PO / POS / ออเดอร์)
                </label>
                <input
                  type="text"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="เช่น PO-2026-019"
                  className="ks-input font-mono-num"
                />
              </div>
              {type === 'IN' && (
                <div>
                  <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                    ต้นทุนต่อหน่วยใหม่ (ถ้าเปลี่ยน)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="เว้นว่างเพื่อใช้ทุนเดิม"
                    className="ks-input font-mono-num"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                หมายเหตุ / เหตุผล
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="รายละเอียดเพิ่มเติม"
                className="ks-input"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-(--border-hairline)">
            <button
              type="button"
              disabled={saveAction.loading}
              onClick={() => setModalOpen(false)}
              className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saveAction.loading}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {saveAction.loading && <Loader2 size={13} className="animate-spin" />}
              {saveAction.loading ? 'กำลังบันทึก...' : 'ยืนยันบันทึกความเคลื่อนไหว'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
