'use client';

import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckSquare,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { DataTable } from '@/components/data-display/DataTable';
import { TablePagination } from '@/components/data-display/TablePagination';
import { DeleteDialog, type DeleteDialogPayload } from '@/components/ui/DeleteDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { CardGridSkeleton, LoadingNotice } from '@/components/ui/LoadingState';
import { Modal } from '@/components/ui/Modal';
import { QuickAddSelect } from '@/components/ui/QuickAddSelect';
import { SearchInput } from '@/components/ui/SearchInput';
import { Tooltip } from '@/components/ui/Tooltip';
import { ViewModeToggle } from '@/components/ui/ViewModeToggle';
import { useInventory } from '@/context/InventoryContext';
import {
  formatNumber,
  generateSku,
  getCategoryBadgeProps,
  getProductStockHealth,
  getRandomCategoryColor,
  getTodayDateString,
  STOCK_HEALTH_META,
} from '@/lib/format';
import { getDefaultPageSize } from '@/lib/inventorySearchApi';
import { canPerformAction } from '@/lib/permissions';
import { exportProductsToExcel } from '@/lib/productExcel';
import { useActionLoading } from '@/lib/useActionLoading';
import { useHotkeyN } from '@/lib/useHotkeyN';
import { useInventorySearch } from '@/lib/useInventorySearch';
import { type FieldErrors, productFormSchema, validateWithSchema } from '@/schemas';
import type { ProductItem, ProductStatus, ViewMode } from '@/types/inventory';
import { ProductExcelImportModal } from '@/views/products/ProductExcelImportModal';

const STATUS_FILTERS = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'in_stock', label: 'พร้อมขาย' },
  { id: 'low_stock', label: 'ใกล้หมด' },
  { id: 'out_of_stock', label: 'สินค้าหมด' },
  { id: 'archived', label: 'พักขาย' },
] as const;

export const ProductsView: React.FC = () => {
  const {
    activeInventory,
    activeInventoryId,
    currentMembership,
    isInitialized,
    authLoading,
    syncStatus,
    products,
    categories,
    warehouses,
    warehouseStocks,
    suppliers,
    getProductWarehouseStock,
    getProductStockBreakdown,
    saveProduct,
    deleteProduct,
    deleteProducts,
    saveCategory,
    saveWarehouse,
    saveSupplier,
    recordStockMovement,
    showToast,
  } = useInventory();

  const [query, setQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterCat, setFilterCat] = useState<string>('all');
  const [filterWarehouse, setFilterWarehouse] = useState<string>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [currentPage, setCurrentPage] = useState(1);
  const [userPageSize, setUserPageSize] = useState<number | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const effectivePageSize = userPageSize ?? getDefaultPageSize(products.length);

  const {
    items,
    total,
    totalPages,
    page: serverPage,
    hasData,
    isLoading,
  } = useInventorySearch<ProductItem>({
    scope: 'products',
    query,
    category: filterCat,
    status: filterStatus,
    warehouse: filterWarehouse,
    page: currentPage,
    limit: effectivePageSize,
  });

  const isInitialLoading =
    !isInitialized || authLoading || (!hasData && isLoading) || (syncStatus === 'syncing' && total === 0 && products.length === 0);
  const isRefreshing = !isInitialLoading && (isLoading || syncStatus === 'syncing');

  const pwsByProductAndWh = useMemo(() => {
    const map = new Map<string, (typeof warehouseStocks)[number]>();
    for (const row of warehouseStocks) {
      map.set(`${row.productId}::${row.warehouseId}`, row);
    }
    return map;
  }, [warehouseStocks]);

  useEffect(() => {
    setUserPageSize(null);
    setCurrentPage(1);
  }, [activeInventoryId]);

  useEffect(() => {
    setCurrentPage(1);
  }, [query, filterStatus, filterCat, filterWarehouse, effectivePageSize]);

  const safePage = total === 0 ? 1 : Math.min(serverPage, totalPages);

  const getDisplayStock = useCallback(
    (item: ProductItem) => {
      if (filterWarehouse === 'all') {
        return {
          current: item.stockQty,
          previous: item.previousStockQty,
          breakdown: getProductStockBreakdown(item.id),
        };
      }
      const row = pwsByProductAndWh.get(`${item.id}::${filterWarehouse}`);
      return {
        current: row ? row.stockQty : item.warehouseId === filterWarehouse ? item.stockQty : 0,
        previous: row?.previousStockQty,
        breakdown: [],
      };
    },
    [filterWarehouse, getProductStockBreakdown, pwsByProductAndWh]
  );

  const canManage = canPerformAction(currentMembership, 'manage_products');
  const canManageCategories = canPerformAction(currentMembership, 'manage_categories');
  const canManageSuppliers = canPerformAction(currentMembership, 'manage_suppliers');
  const canStockIn = canPerformAction(currentMembership, 'stock_in');
  const canStockOut = canPerformAction(currentMembership, 'stock_out');
  const canStockAdjust = canPerformAction(currentMembership, 'stock_adjust');
  const canAnyStockAction = canStockIn || canStockOut || canStockAdjust;

  // Product Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductItem | null>(null);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [unit, setUnit] = useState('ชิ้น');
  const [stockQty, setStockQty] = useState('0');
  const [binLocation, setBinLocation] = useState('');
  const [status, setStatus] = useState<ProductStatus>('active');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  // Quick IN/OUT/ADJUST Modal
  const [quickAdjust, setQuickAdjust] = useState<{
    product: ProductItem;
    type: 'IN' | 'OUT' | 'ADJUST';
  } | null>(null);
  const [quickAdjustDir, setQuickAdjustDir] = useState<'increase' | 'decrease'>('increase');
  const [quickWarehouseId, setQuickWarehouseId] = useState('');
  const [quickQty, setQuickQty] = useState('');
  const [quickQtyError, setQuickQtyError] = useState('');
  const [quickNote, setQuickNote] = useState('');

  // Multi-select & Bulk Delete State
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const lastSelectedIndexRef = useRef<number | null>(null);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);

  const showSelection = canManage && selectionMode;

  // Delete Confirmation Dialog
  const [deleteTarget, setDeleteTarget] = useState<DeleteDialogPayload | null>(null);
  const saveAction = useActionLoading();
  const quickAction = useActionLoading();
  const deleteAction = useActionLoading();
  const bulkDeleteAction = useActionLoading();
  const exportAction = useActionLoading();

  useEffect(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    lastSelectedIndexRef.current = null;
  }, [activeInventoryId]);

  const pageItemIds = useMemo(() => items.map((p) => p.id), [items]);
  const selectedOnPageCount = useMemo(
    () => pageItemIds.filter((id) => selectedIds.has(id)).length,
    [pageItemIds, selectedIds]
  );
  const allOnPageSelected = pageItemIds.length > 0 && selectedOnPageCount === pageItemIds.length;
  const someOnPageSelected = selectedOnPageCount > 0 && !allOnPageSelected;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someOnPageSelected;
    }
  }, [someOnPageSelected, showSelection]);

  const toggleSelectOne = useCallback(
    (id: string, index: number, shiftKey: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastSelectedIndexRef.current !== null && pageItemIds.length > 0) {
          const start = Math.min(lastSelectedIndexRef.current, index);
          const end = Math.max(lastSelectedIndexRef.current, index);
          const shouldSelect = !prev.has(id);
          for (let i = start; i <= end; i++) {
            const targetId = pageItemIds[i];
            if (!targetId) continue;
            if (shouldSelect) next.add(targetId);
            else next.delete(targetId);
          }
        } else if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
      lastSelectedIndexRef.current = index;
    },
    [pageItemIds]
  );

  const toggleSelectAllOnPage = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        for (const id of pageItemIds) next.delete(id);
      } else {
        for (const id of pageItemIds) next.add(id);
      }
      return next;
    });
    lastSelectedIndexRef.current = null;
  }, [allOnPageSelected, pageItemIds]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    lastSelectedIndexRef.current = null;
  }, []);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    lastSelectedIndexRef.current = null;
  }, []);

  useEffect(() => {
    if (
      !selectionMode ||
      modalOpen ||
      quickAdjust ||
      importModalOpen ||
      deleteTarget ||
      bulkDeleteOpen
    ) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitSelectionMode();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectionMode,
    modalOpen,
    quickAdjust,
    importModalOpen,
    deleteTarget,
    bulkDeleteOpen,
    exitSelectionMode,
  ]);

  const bulkDeletePayload = useMemo<DeleteDialogPayload | null>(() => {
    if (!bulkDeleteOpen || selectedIds.size === 0) return null;
    const prodNameMap = new Map(products.map((p) => [p.id, p.name]));
    const selectedList = Array.from(selectedIds);
    const previewNames = selectedList
      .slice(0, 3)
      .map((id) => prodNameMap.get(id) || id)
      .join(', ');
    const remaining = selectedList.length - 3;
    return {
      id: '__bulk__',
      name: `${selectedList.length} รายการ`,
      title: `ยืนยันการลบสินค้า ${formatNumber(selectedList.length)} รายการ`,
      description: `คุณต้องการลบสินค้า ${previewNames}${
        remaining > 0 ? ` และอีก ${formatNumber(remaining)} รายการ` : ''
      } ใช่หรือไม่?`,
      warning: `สินค้าทั้ง ${formatNumber(selectedList.length)} รายการและยอดสต็อกแยกจุดจัดเก็บที่เกี่ยวข้องจะถูกลบออกจากคลังนี้อย่างถาวร`,
      confirmLabel: `ลบ ${formatNumber(selectedList.length)} รายการ`,
    };
  }, [bulkDeleteOpen, selectedIds, products]);

  const openQuickAdjust = (product: ProductItem, type: 'IN' | 'OUT' | 'ADJUST') => {
    setQuickQty('');
    setQuickQtyError('');
    setQuickNote('');
    setQuickAdjustDir('increase');
    setQuickWarehouseId(
      product.warehouseId || warehouses.find((w) => w.isDefault)?.id || warehouses[0]?.id || ''
    );
    setQuickAdjust({ product, type });
  };

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const whMap = useMemo(() => new Map(warehouses.map((w) => [w.id, w])), [warehouses]);

  const openCreateModal = useCallback(() => {
    if (!canManage) return;
    setEditing(null);
    setSku(generateSku(categories[0]?.code || 'SKU'));
    setBarcode('');
    setName('');
    setCategoryId(categories[0]?.id || '');
    setWarehouseId(warehouses.find((w) => w.isDefault)?.id || warehouses[0]?.id || '');
    setSupplierId(suppliers[0]?.id || '');
    setUnit('ชิ้น');
    setStockQty('0');
    setBinLocation('');
    setStatus('active');
    setNotes('');
    setFieldErrors({});
    setModalOpen(true);
  }, [canManage, categories, warehouses, suppliers]);

  useHotkeyN(
    !modalOpen && !quickAdjust && !importModalOpen && !selectionMode && canManage,
    openCreateModal
  );

  const openEditModal = (item: ProductItem) => {
    setEditing(item);
    setSku(item.sku);
    setBarcode(item.barcode || '');
    setName(item.name);
    setCategoryId(item.categoryId || '');
    setWarehouseId(item.warehouseId || '');
    setSupplierId(item.supplierId || '');
    setUnit(item.unit);
    setStockQty(String(item.stockQty));
    setBinLocation(item.binLocation || '');
    setStatus(item.status);
    setNotes(item.notes || '');
    setFieldErrors({});
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateWithSchema(productFormSchema, {
      sku,
      barcode: barcode || undefined,
      name,
      categoryId: categoryId || undefined,
      warehouseId: warehouseId || undefined,
      supplierId: supplierId || undefined,
      unit,
      costPrice: editing ? editing.costPrice : 0,
      sellingPrice: editing ? editing.sellingPrice : 0,
      stockQty: stockQty.trim() === '' ? 0 : Number(stockQty),
      minStock: editing ? editing.minStock : 0,
      binLocation: binLocation || undefined,
      status,
      notes: notes || undefined,
    });
    if (!res.ok) {
      setFieldErrors(res.fieldErrors);
      return;
    }

    await saveAction.run(() => {
      const saved = saveProduct({
        id: editing?.id,
        ...res.data,
      });
      if (!saved.ok) {
        setFieldErrors({ sku: saved.error || 'บันทึกไม่สำเร็จ' });
        showToast(saved.error || 'บันทึกไม่สำเร็จ', 'error');
        return;
      }
      setModalOpen(false);
    });
  };

  const handleQuickAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAdjust) return;
    const qty = Number(quickQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setQuickQtyError('กรุณาระบุจำนวนเต็มที่มากกว่า 0');
      return;
    }
    setQuickQtyError('');
    await quickAction.run(() => {
      const res = recordStockMovement({
        productId: quickAdjust.product.id,
        type: quickAdjust.type,
        quantity: qty,
        adjustDirection: quickAdjust.type === 'ADJUST' ? quickAdjustDir : undefined,
        warehouseId: quickWarehouseId || undefined,
        note: quickNote || undefined,
        movementDate: getTodayDateString(),
      });
      if (!res.ok) {
        showToast(res.error || 'ไม่สามารถบันทึกรายการได้', 'error');
        return;
      }
      setQuickAdjust(null);
      setQuickQty('');
      setQuickQtyError('');
      setQuickNote('');
    });
  };

  const handleExportExcel = async () => {
    await exportAction.run(async () => {
      try {
        const q = query.trim().toLowerCase();
        const exportList = products.filter((p) => {
          if (filterCat !== 'all' && p.categoryId !== filterCat) return false;
          if (filterWarehouse !== 'all') {
            const inWh =
              pwsByProductAndWh.has(`${p.id}::${filterWarehouse}`) ||
              p.warehouseId === filterWarehouse;
            if (!inWh) return false;
          }
          const effectiveQty =
            filterWarehouse !== 'all' && pwsByProductAndWh.has(`${p.id}::${filterWarehouse}`)
              ? pwsByProductAndWh.get(`${p.id}::${filterWarehouse}`)!.stockQty
              : p.stockQty;
          if (
            filterStatus !== 'all' &&
            getProductStockHealth({
              stockQty: effectiveQty,
              minStock: p.minStock,
              status: p.status,
            }) !== filterStatus
          ) {
            return false;
          }
          if (!q) return true;
          return (
            p.name.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            (p.barcode || '').toLowerCase().includes(q) ||
            (p.binLocation || '').toLowerCase().includes(q) ||
            (p.notes || '').toLowerCase().includes(q)
          );
        });
        await exportProductsToExcel(exportList, suppliers, {
          warehouses,
          warehouseStocks,
          filterWarehouseId: filterWarehouse,
        });
        showToast(`ส่งออกไฟล์ Excel รายการสินค้าแล้ว (${formatNumber(exportList.length)} รายการ)`);
      } catch (err) {
        showToast(
          err instanceof Error ? `ส่งออกไฟล์ Excel ไม่สำเร็จ: ${err.message}` : 'ส่งออกไฟล์ Excel ไม่สำเร็จ',
          'error'
        );
      }
    });
  };

  return (
    <div className="space-y-5 animate-ks-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">รายการสินค้า &amp; SKU</h1>
          <p className="text-xs text-(--text-secondary) mt-0.5 flex items-center gap-2 flex-wrap">
            <span>
              คลัง {activeInventory?.name} ·{' '}
              {isInitialLoading
                ? 'กำลังโหลดรายการสินค้า...'
                : `ทั้งหมด ${formatNumber(total)} รายการ`}
            </span>
            {isRefreshing && (
              <span className="inline-flex items-center gap-1 text-[11px] text-(--text-muted)">
                <Loader2 size={11} className="animate-spin" />
                กำลังอัปเดต...
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <RoleGuard action="manage_products">
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="ks-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Upload size={14} />
              นำเข้า Excel
            </button>
          </RoleGuard>
          <RoleGuard action="export_data">
            <button
              type="button"
              disabled={exportAction.loading}
              onClick={handleExportExcel}
              className="ks-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {exportAction.loading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              ส่งออก Excel
            </button>
          </RoleGuard>
          <ViewModeToggle mode={viewMode} onChange={setViewMode} />
          <RoleGuard action="manage_products">
            <button
              type="button"
              onClick={openCreateModal}
              title="เพิ่มสินค้า (คีย์ลัด N)"
              aria-keyshortcuts="n"
              className="ks-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus size={14} />
              เพิ่มสินค้า
              <kbd className="ks-kbd ml-1 hidden sm:inline-flex" aria-hidden="true">
                N
              </kbd>
            </button>
          </RoleGuard>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="ks-card p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <SearchInput
            value={query}
            onChange={setQuery}
            isLoading={isLoading}
            placeholder="ค้นหาชื่อสินค้า, SKU, บาร์โค้ด หรือช่องเก็บ..."
            className="sm:col-span-2"
          />
          <select
            value={filterCat}
            onChange={(e) => setFilterCat(e.target.value)}
            aria-label="กรองตามหมวดหมู่"
            className="ks-input text-xs sm:text-sm"
          >
            <option value="all">ทุกหมวดหมู่ ({categories.length})</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={filterWarehouse}
            onChange={(e) => setFilterWarehouse(e.target.value)}
            aria-label="กรองตามจุดจัดเก็บ"
            className="ks-input text-xs sm:text-sm"
          >
            <option value="all">ทุกจุดจัดเก็บ ({warehouses.length})</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {STATUS_FILTERS.map((tab) => {
              const active = filterStatus === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterStatus(tab.id)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    active
                      ? 'bg-(--text-primary) text-(--text-inverse)'
                      : 'bg-(--bg-subtle) text-(--text-secondary) hover:bg-(--bg-hover)'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {canManage && !isInitialLoading && items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (selectionMode) exitSelectionMode();
                else setSelectionMode(true);
              }}
              aria-pressed={selectionMode}
              className={
                selectionMode
                  ? 'px-2.5 py-1 rounded-md text-xs font-medium bg-(--text-primary) text-(--text-inverse) inline-flex items-center gap-1.5 transition-colors'
                  : 'ks-btn-secondary px-2.5 py-1 text-xs inline-flex items-center gap-1.5'
              }
            >
              {selectionMode ? (
                <>
                  <X size={13} />
                  ออกจากโหมดเลือก
                </>
              ) : (
                <>
                  <CheckSquare size={13} />
                  เลือกหลายรายการ
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Loading / Empty / No-Results State */}
      {isInitialLoading ? (
        <>
          {viewMode === 'table' && (
            <DataTable
              headers={[
                { label: 'สินค้า / SKU' },
                { label: 'หมวดหมู่ & จุดเก็บ' },
                { label: 'สต็อกเดิม', align: 'right' },
                { label: 'สต็อกล่าสุด', align: 'right' },
                { label: 'สถานะ' },
                { label: 'จัดการ', align: 'right' },
              ]}
              loading
              loadingMessage="กำลังโหลดรายการสินค้า..."
              skeletonRows={6}
            />
          )}
          <CardGridSkeleton
            count={6}
            mobileOnly={viewMode === 'table'}
            message="กำลังโหลดรายการสินค้า..."
          />
        </>
      ) : items.length === 0 ? (
        query.trim().length > 0 ||
        filterStatus !== 'all' ||
        filterCat !== 'all' ||
        filterWarehouse !== 'all' ? (
          <EmptyState
            variant="no-results"
            title="ไม่พบรายการสินค้าตามเงื่อนไขที่ค้นหา"
            description="ลองเปลี่ยนคำค้นหา หรือล้างตัวกรองสถานะ หมวดหมู่ และจุดจัดเก็บเพื่อดูสินค้าทั้งหมด"
            action={
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setFilterStatus('all');
                  setFilterCat('all');
                  setFilterWarehouse('all');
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
            title="ยังไม่มีรายการสินค้าในคลังนี้"
            description="เริ่มต้นเพิ่มสินค้าชิ้นแรกเข้าคลัง เพื่อจัดการ SKU และติดตามยอดคงเหลือ"
            action={
              canManage ? (
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="ks-btn-primary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus size={14} />
                    เพิ่มสินค้าแรก
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(true)}
                    className="ks-btn-secondary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                  >
                    <FileSpreadsheet size={14} />
                    นำเข้าจาก Excel
                  </button>
                </div>
              ) : undefined
            }
          />
        )
      ) : (
        <>
          {/* Bulk Selection Action Bar */}
          {showSelection && (
            <div className="ks-card flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-2.5 bg-(--bg-subtle) border-(--border-strong)">
              <div className="flex items-center gap-3 flex-wrap text-xs">
                {selectedIds.size > 0 ? (
                  <>
                    <span className="font-semibold text-(--text-primary) font-mono-num">
                      เลือกแล้ว {formatNumber(selectedIds.size)} รายการ
                    </span>
                    {!allOnPageSelected && pageItemIds.length > 0 && (
                      <button
                        type="button"
                        onClick={toggleSelectAllOnPage}
                        className="text-(--pastel-slate-text) hover:underline font-medium"
                      >
                        เลือกทั้งหน้านี้ ({formatNumber(pageItemIds.length)})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="text-(--text-muted) hover:text-(--text-primary) underline-offset-2 hover:underline"
                    >
                      ล้างการเลือก
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-(--text-secondary)">
                      โหมดเลือกหลายรายการ · คลิกที่แถวหรือช่องทำเครื่องหมายเพื่อเลือก (กด{' '}
                      <kbd className="ks-kbd">Shift</kbd> เลือกเป็นช่วง)
                    </span>
                    {pageItemIds.length > 0 && (
                      <button
                        type="button"
                        onClick={toggleSelectAllOnPage}
                        className="text-(--pastel-slate-text) hover:underline font-medium"
                      >
                        เลือกทั้งหน้านี้ ({formatNumber(pageItemIds.length)})
                      </button>
                    )}
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={bulkDeleteAction.loading}
                  onClick={exitSelectionMode}
                  className="ks-btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={bulkDeleteAction.loading || selectedIds.size === 0}
                  onClick={() => setBulkDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: 'var(--bar-rose)',
                    color: '#ffffff',
                  }}
                >
                  <Trash2 size={13} />
                  ลบที่เลือก ({formatNumber(selectedIds.size)})
                </button>
              </div>
            </div>
          )}

          {/* Desktop Table View */}
          {viewMode === 'table' && (
            <DataTable
              headerLeading={
                showSelection ? (
                  <input
                    ref={selectAllCheckboxRef}
                    type="checkbox"
                    checked={allOnPageSelected}
                    onChange={toggleSelectAllOnPage}
                    aria-label="เลือกสินค้าทั้งหมดในหน้านี้"
                    className="h-4 w-4 rounded border-(--border-strong) accent-(--text-primary) cursor-pointer align-middle"
                  />
                ) : undefined
              }
              headers={[
                { label: 'สินค้า / SKU' },
                { label: 'หมวดหมู่ & จุดเก็บ' },
                { label: 'สต็อกเดิม', align: 'right' },
                { label: 'สต็อกล่าสุด', align: 'right' },
                { label: 'สถานะ' },
                { label: 'จัดการ', align: 'right' },
              ]}
              isRefreshing={isRefreshing}
              loadingMessage="กำลังอัปเดตรายการสินค้า..."
            >
              {items.map((item, idx) => {
                const cat = catMap.get(item.categoryId || '');
                const wh = whMap.get(item.warehouseId || '');
                const displayStock = getDisplayStock(item);
                const isSelected = selectedIds.has(item.id);
                const health = STOCK_HEALTH_META[
                  getProductStockHealth({
                    stockQty: displayStock.current,
                    minStock: item.minStock,
                    status: item.status,
                  })
                ];
                const delta =
                  displayStock.previous !== undefined
                    ? displayStock.current - displayStock.previous
                    : undefined;
                return (
                  <tr
                    key={item.id}
                    onClick={
                      showSelection
                        ? (e) => {
                            if (
                              (e.target as HTMLElement).closest(
                                'button, input, a, select, label'
                              )
                            ) {
                              return;
                            }
                            toggleSelectOne(item.id, idx, e.shiftKey);
                          }
                        : undefined
                    }
                    className={`transition-colors ${
                      showSelection ? 'cursor-pointer select-none' : ''
                    } ${
                      showSelection && isSelected
                        ? 'bg-(--bg-subtle)'
                        : 'hover:bg-(--bg-subtle)'
                    }`}
                  >
                    {showSelection && (
                      <td className="w-10 pl-4 pr-1 py-3 align-middle">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            const shiftKey =
                              (e.nativeEvent as MouseEvent | undefined)?.shiftKey ?? false;
                            toggleSelectOne(item.id, idx, shiftKey);
                          }}
                          aria-label={`เลือกสินค้า ${item.name}`}
                          className="h-4 w-4 rounded border-(--border-strong) accent-(--text-primary) cursor-pointer align-middle"
                        />
                      </td>
                    )}
                    <td className={`${showSelection ? 'px-3' : 'px-4'} py-3`}>
                      <div className="font-medium text-(--text-primary)">{item.name}</div>
                      <div className="text-[11.5px] font-mono-num text-(--text-muted)">
                        {item.sku}
                        {item.barcode ? ` · ${item.barcode}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {cat && (() => {
                          const badge = getCategoryBadgeProps(cat.color);
                          return (
                            <span className={badge.className} style={badge.style}>
                              {cat.name}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="text-[11px] text-(--text-muted) mt-0.5">
                        {filterWarehouse !== 'all'
                          ? whMap.get(filterWarehouse)?.name || '-'
                          : wh?.name || '-'}
                        {item.binLocation ? ` · ช่อง ${item.binLocation}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      {displayStock.previous !== undefined ? (
                        <div className="text-(--text-secondary)">
                          {formatNumber(displayStock.previous)}{' '}
                          <span className="text-[11px] text-(--text-muted)">{item.unit}</span>
                        </div>
                      ) : (
                        <span className="text-(--text-muted)">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <span className="font-semibold text-(--text-primary)">
                          {formatNumber(displayStock.current)}{' '}
                          <span className="text-xs font-normal text-(--text-muted)">
                            {item.unit}
                          </span>
                        </span>
                        {delta !== undefined && (
                          <span
                            className={`ks-badge text-[10px] ${
                              delta > 0
                                ? 'ks-badge-positive'
                                : delta < 0
                                ? 'ks-badge-danger'
                                : 'ks-badge-neutral'
                            }`}
                          >
                            {delta > 0
                              ? `+${formatNumber(delta)}`
                              : delta < 0
                              ? formatNumber(delta)
                              : 'เท่าเดิม'}
                          </span>
                        )}
                      </div>
                      {filterWarehouse === 'all' && displayStock.breakdown.length > 0 && (
                        <div className="mt-1 flex flex-wrap justify-end gap-1">
                          {displayStock.breakdown.map((b) => (
                            <span
                              key={b.warehouseId}
                              className="inline-flex items-center rounded bg-(--bg-subtle) border border-(--border-hairline) px-1.5 py-0.5 text-[10.5px] text-(--text-secondary)"
                            >
                              {b.warehouseName}: {formatNumber(b.stockQty)}
                              {b.previousStockQty !== undefined
                                ? ` (เดิม ${formatNumber(b.previousStockQty)})`
                                : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className={`ks-badge ${health.badgeClass}`}>{health.label}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <RoleGuard action="stock_in">
                          <Tooltip content="รับเข้าด่วน (+IN)">
                            <button
                              type="button"
                              onClick={() => openQuickAdjust(item, 'IN')}
                              aria-label="รับเข้าด่วน (+IN)"
                              className="ks-btn-ghost p-1.5 text-(--pastel-sage-text)"
                            >
                              <ArrowDownLeft size={15} />
                            </button>
                          </Tooltip>
                        </RoleGuard>
                        <RoleGuard action="stock_out">
                          <Tooltip content="เบิกออกด่วน (-OUT)">
                            <button
                              type="button"
                              onClick={() => openQuickAdjust(item, 'OUT')}
                              aria-label="เบิกออกด่วน (-OUT)"
                              className="ks-btn-ghost p-1.5 text-(--pastel-rose-text)"
                            >
                              <ArrowUpRight size={15} />
                            </button>
                          </Tooltip>
                        </RoleGuard>
                        <RoleGuard action="manage_products">
                          <Tooltip content="แก้ไขสินค้า">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              aria-label="แก้ไขสินค้า"
                              className="ks-btn-ghost p-1.5"
                            >
                              <Pencil size={14} />
                            </button>
                          </Tooltip>
                          <Tooltip content="ลบสินค้า">
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  id: item.id,
                                  name: item.name,
                                  entityLabel: 'สินค้า',
                                  warning: `รหัส SKU: ${item.sku} จะถูกลบออกจากคลังนี้อย่างถาวร`,
                                })
                              }
                              aria-label="ลบสินค้า"
                              className="ks-btn-ghost p-1.5 hover:text-(--pastel-rose-text)"
                            >
                              <Trash2 size={14} />
                            </button>
                          </Tooltip>
                        </RoleGuard>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </DataTable>
          )}

          {/* Responsive Card Grid (always on mobile, or when viewMode === 'grid') */}
          {isRefreshing && (
            <div className={viewMode === 'table' ? 'md:hidden' : ''}>
              <LoadingNotice message="กำลังอัปเดตรายการสินค้า..." />
            </div>
          )}
          <div
            className={`${
              viewMode === 'table' ? 'grid md:hidden' : 'grid'
            } grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 transition-opacity duration-150 ${
              isRefreshing ? 'opacity-70' : 'opacity-100'
            }`}
          >
            {items.map((item, idx) => {
              const cat = catMap.get(item.categoryId || '');
              const displayStock = getDisplayStock(item);
              const isSelected = selectedIds.has(item.id);
              const health = STOCK_HEALTH_META[
                getProductStockHealth({
                  stockQty: displayStock.current,
                  minStock: item.minStock,
                  status: item.status,
                })
              ];
              const delta =
                displayStock.previous !== undefined
                  ? displayStock.current - displayStock.previous
                  : undefined;
              return (
                <div
                  key={item.id}
                  onClick={
                    showSelection
                      ? (e) => {
                          if (
                            (e.target as HTMLElement).closest(
                              'button, input, a, select, label'
                            )
                          ) {
                            return;
                          }
                          toggleSelectOne(item.id, idx, e.shiftKey);
                        }
                      : undefined
                  }
                  className={`ks-card ks-card-interactive p-4 flex flex-col justify-between gap-3 ${
                    showSelection ? 'cursor-pointer select-none' : ''
                  } ${
                    showSelection && isSelected
                      ? 'ring-1 ring-(--text-primary)/40 bg-(--bg-subtle)/40'
                      : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {showSelection && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              const shiftKey =
                                (e.nativeEvent as MouseEvent | undefined)?.shiftKey ?? false;
                              toggleSelectOne(item.id, idx, shiftKey);
                            }}
                            aria-label={`เลือกสินค้า ${item.name}`}
                            className="h-4 w-4 shrink-0 rounded border-(--border-strong) accent-(--text-primary) cursor-pointer"
                          />
                        )}
                        <span className="font-mono-num text-[11px] text-(--text-muted) truncate">
                          {item.sku}
                        </span>
                      </div>
                      <span className={`ks-badge ${health.badgeClass}`}>{health.label}</span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold leading-snug">{item.name}</h3>
                    {cat && (() => {
                      const badge = getCategoryBadgeProps(cat.color);
                      return (
                        <div className="mt-1.5">
                          <span className={badge.className} style={badge.style}>
                            {cat.name}
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="pt-3 border-t border-(--border-hairline) space-y-2.5">
                    <div className="grid grid-cols-2 gap-2 rounded-lg bg-(--bg-subtle) border border-(--border-hairline) p-2.5 font-mono-num">
                      <div>
                        <div className="text-[10.5px] text-(--text-muted)">สต็อกเดิม</div>
                        <div className="mt-0.5 text-sm font-medium text-(--text-secondary)">
                          {displayStock.previous !== undefined ? (
                            <>
                              {formatNumber(displayStock.previous)}{' '}
                              <span className="text-[11px] font-normal text-(--text-muted)">
                                {item.unit}
                              </span>
                            </>
                          ) : (
                            '—'
                          )}
                        </div>
                      </div>
                      <div className="border-l border-(--border-hairline) pl-2.5">
                        <div className="flex items-center gap-1.5 text-[10.5px] text-(--text-muted)">
                          <span>สต็อกล่าสุด</span>
                          {delta !== undefined && (
                            <span
                              className={`ks-badge text-[9.5px] px-1.5 py-0 ${
                                delta > 0
                                  ? 'ks-badge-positive'
                                  : delta < 0
                                  ? 'ks-badge-danger'
                                  : 'ks-badge-neutral'
                              }`}
                            >
                              {delta > 0
                                ? `+${formatNumber(delta)}`
                                : delta < 0
                                ? formatNumber(delta)
                                : 'เท่าเดิม'}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-base font-semibold text-(--text-primary)">
                          {formatNumber(displayStock.current)}{' '}
                          <span className="text-[11px] font-normal text-(--text-muted)">
                            {item.unit}
                          </span>
                        </div>
                      </div>
                    </div>

                    {filterWarehouse === 'all' && displayStock.breakdown.length > 0 && (
                      <div className="flex flex-wrap gap-1 font-mono-num">
                        {displayStock.breakdown.map((b) => (
                          <span
                            key={b.warehouseId}
                            className="inline-flex items-center rounded bg-(--bg-subtle) border border-(--border-hairline) px-1.5 py-0.5 text-[10.5px] text-(--text-secondary)"
                          >
                            {b.warehouseName}: {formatNumber(b.stockQty)}
                            {b.previousStockQty !== undefined
                              ? ` (เดิม ${formatNumber(b.previousStockQty)})`
                              : ''}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-1">
                      <RoleGuard action="stock_in">
                        <Tooltip content="รับเข้าด่วน (+IN)">
                          <button
                            type="button"
                            onClick={() => openQuickAdjust(item, 'IN')}
                            className="ks-btn-secondary px-2 py-1 text-[11px]"
                          >
                            +รับ
                          </button>
                        </Tooltip>
                      </RoleGuard>
                      <RoleGuard action="stock_out">
                        <Tooltip content="เบิกออกด่วน (-OUT)">
                          <button
                            type="button"
                            onClick={() => openQuickAdjust(item, 'OUT')}
                            className="ks-btn-secondary px-2 py-1 text-[11px]"
                          >
                            -เบิก
                          </button>
                        </Tooltip>
                      </RoleGuard>
                      <RoleGuard action="manage_products">
                        <Tooltip content="แก้ไขสินค้า">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="ks-btn-ghost p-1.5"
                            aria-label="แก้ไขสินค้า"
                          >
                            <Pencil size={14} />
                          </button>
                        </Tooltip>
                      </RoleGuard>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Server-Side Pagination */}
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

      {/* Create / Edit Product Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'แก้ไขข้อมูลสินค้า' : 'เพิ่มสินค้าใหม่เข้าคลัง'}
        subtitle={`คลัง: ${activeInventory?.name}`}
        maxWidthClass="sm:max-w-2xl"
        autoFocus={!editing}
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Section 1: Basic Info */}
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
              ข้อมูลพื้นฐาน
            </div>
            <div>
              <FormLabel required>ชื่อสินค้า</FormLabel>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ระบุชื่อสินค้า ขนาด หรือรุ่น"
                className="ks-input"
              />
              <FieldError message={fieldErrors.name} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <FormLabel required>รหัสสินค้า (SKU)</FormLabel>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value.toUpperCase())}
                    className="ks-input font-mono-num uppercase"
                  />
                  <Tooltip content="สุ่ม SKU อัตโนมัติ">
                    <button
                      type="button"
                      onClick={() => setSku(generateSku(catMap.get(categoryId)?.code || 'SKU'))}
                      aria-label="สุ่ม SKU อัตโนมัติ"
                      className="ks-btn-secondary px-2.5 h-full shrink-0 inline-flex items-center justify-center"
                    >
                      <Sparkles size={14} />
                    </button>
                  </Tooltip>
                </div>
                <FieldError message={fieldErrors.sku} />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  บาร์โค้ด (Barcode)
                </label>
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="885..."
                  className="ks-input font-mono-num"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Classification & Location */}
          <div className="space-y-3 pt-4 border-t border-(--border-hairline)">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
              การจัดหมวดหมู่และตำแหน่ง
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  หมวดหมู่
                </label>
                <QuickAddSelect
                  value={categoryId}
                  onChange={setCategoryId}
                  options={categories.map((c) => ({ value: c.id, label: c.name }))}
                  placeholder="— ไม่ระบุ —"
                  quickAddLabel="＋ เพิ่มหมวดหมู่ด่วน..."
                  quickAddPlaceholder="ชื่อหมวดหมู่ใหม่..."
                  canQuickAdd={canManageCategories}
                  onQuickAdd={(quickName) =>
                    saveCategory({
                      name: quickName,
                      code: `CAT-${Math.floor(100 + Math.random() * 900)}`,
                      color: getRandomCategoryColor(),
                    })
                  }
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  จุดจัดเก็บ
                </label>
                <QuickAddSelect
                  value={warehouseId}
                  onChange={setWarehouseId}
                  options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                  placeholder="— ไม่ระบุ —"
                  quickAddLabel="＋ เพิ่มจุดจัดเก็บด่วน..."
                  quickAddPlaceholder="ชื่อจุดจัดเก็บใหม่..."
                  canQuickAdd={canManageCategories}
                  onQuickAdd={(quickName) =>
                    saveWarehouse({
                      name: quickName,
                      code: `WH-${Math.floor(10 + Math.random() * 90)}`,
                    })
                  }
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  ซัพพลายเออร์หลัก
                </label>
                <QuickAddSelect
                  value={supplierId}
                  onChange={setSupplierId}
                  options={suppliers.map((s) => ({ value: s.id, label: s.name }))}
                  placeholder="— ไม่ระบุ —"
                  quickAddLabel="＋ เพิ่มซัพพลายเออร์ด่วน..."
                  quickAddPlaceholder="ชื่อซัพพลายเออร์ใหม่..."
                  canQuickAdd={canManageSuppliers}
                  onQuickAdd={(quickName) => saveSupplier({ name: quickName })}
                />
              </div>
            </div>
          </div>

          {/* Section 3: Stock & Unit */}
          <div className="space-y-3 pt-4 border-t border-(--border-hairline)">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
              สต็อกและหน่วยนับ
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="flex items-center justify-between gap-1 text-xs font-medium text-(--text-secondary) mb-1">
                  <span className="inline-flex items-center gap-1">
                    {editing ? 'ยอดคงเหลือ' : 'ยอดตั้งต้น'}
                    {editing && <Lock size={11} className="text-(--text-muted)" />}
                  </span>
                  {editing && canAnyStockAction && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = editing;
                        setModalOpen(false);
                        openQuickAdjust(
                          target,
                          canStockAdjust ? 'ADJUST' : canStockIn ? 'IN' : 'OUT'
                        );
                      }}
                      className="text-[11px] font-medium text-(--pastel-slate-text) hover:underline inline-flex items-center gap-0.5"
                    >
                      <ArrowLeftRight size={10} />
                      ปรับยอดสต็อก
                    </button>
                  )}
                </label>
                {editing ? (
                  <Tooltip content="ไม่สามารถแก้ยอดคงเหลือโดยตรงได้ เพื่อรักษาความถูกต้องของบัญชีสต็อก กรุณาใช้ปุ่มปรับยอดสต็อก">
                    <div className="ks-input font-mono-num bg-(--bg-subtle) text-(--text-secondary) cursor-not-allowed flex items-center justify-between">
                      <span>{formatNumber(editing.stockQty)}</span>
                      <span className="text-[11px] text-(--text-muted)">{editing.unit}</span>
                    </div>
                  </Tooltip>
                ) : (
                  <input
                    type="number"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    placeholder="0"
                    className="ks-input font-mono-num"
                  />
                )}
              </div>
              <div>
                <FormLabel required>หน่วยนับ</FormLabel>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="ชิ้น / ถุง / กล่อง"
                  className="ks-input"
                />
                <FieldError message={fieldErrors.unit} />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  ช่องวาง (Bin / Shelf)
                </label>
                <input
                  type="text"
                  value={binLocation}
                  onChange={(e) => setBinLocation(e.target.value)}
                  placeholder="เช่น A-01"
                  className="ks-input font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  สถานะสินค้า
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProductStatus)}
                  className="ks-input text-xs sm:text-sm"
                >
                  <option value="active">เปิดขายปกติ (Active)</option>
                  <option value="archived">พักขายชั่วคราว (Archived)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 4: Notes */}
          <div className="pt-4 border-t border-(--border-hairline)">
            <label className="block text-xs font-medium text-(--text-secondary) mb-1">
              หมายเหตุเพิ่มเติม
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="รายละเอียดเพิ่มเติม เช่น ล็อตสินค้า หรือเงื่อนไขการจัดเก็บ"
              className="ks-input"
            />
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
              {saveAction.loading
                ? 'กำลังบันทึก...'
                : editing
                ? 'บันทึกการแก้ไข'
                : 'เพิ่มสินค้าเข้าคลัง'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick IN / OUT / ADJUST Modal */}
      <Modal
        open={Boolean(quickAdjust)}
        onClose={() => setQuickAdjust(null)}
        title={
          quickAdjust?.type === 'IN'
            ? 'รับสินค้าเข้าด่วน (+IN)'
            : quickAdjust?.type === 'OUT'
            ? 'เบิก/ขายสินค้าออกด่วน (-OUT)'
            : 'ปรับยอดสต็อกด่วน (ADJUST)'
        }
        subtitle={
          quickAdjust
            ? `${quickAdjust.product.sku} · ${quickAdjust.product.name} (คงเหลือรวม ${quickAdjust.product.stockQty} ${quickAdjust.product.unit})`
            : undefined
        }
      >
        <form onSubmit={handleQuickAdjust} className="space-y-4">
          {quickAdjust?.type === 'ADJUST' && (
            <div>
              <FormLabel required>ทิศทางการปรับยอด</FormLabel>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setQuickAdjustDir('increase')}
                  className={`py-2 px-2 rounded-md border text-xs font-medium transition-colors ${
                    quickAdjustDir === 'increase'
                      ? 'border-(--text-primary) bg-(--text-primary) text-(--text-inverse)'
                      : 'border-(--border-hairline) bg-(--bg-subtle) text-(--text-secondary)'
                  }`}
                >
                  ปรับเพิ่ม (+)
                </button>
                <button
                  type="button"
                  onClick={() => setQuickAdjustDir('decrease')}
                  className={`py-2 px-2 rounded-md border text-xs font-medium transition-colors ${
                    quickAdjustDir === 'decrease'
                      ? 'border-(--text-primary) bg-(--text-primary) text-(--text-inverse)'
                      : 'border-(--border-hairline) bg-(--bg-subtle) text-(--text-secondary)'
                  }`}
                >
                  ปรับลด (-)
                </button>
              </div>
            </div>
          )}

          {warehouses.length > 0 && quickAdjust && (
            <div>
              <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                จุดจัดเก็บ
              </label>
              <select
                value={quickWarehouseId}
                onChange={(e) => setQuickWarehouseId(e.target.value)}
                className="ks-input text-xs sm:text-sm"
              >
                <option value="">— ไม่ระบุจุดจัดเก็บ —</option>
                {warehouses.map((w) => {
                  const whQty = getProductWarehouseStock(quickAdjust.product.id, w.id);
                  return (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.code}) — คงเหลือ {formatNumber(whQty)} {quickAdjust.product.unit}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div>
            <FormLabel required>จำนวน ({quickAdjust?.product.unit})</FormLabel>
            <input
              type="number"
              min={1}
              autoFocus
              value={quickQty}
              onChange={(e) => {
                setQuickQty(e.target.value);
                if (quickQtyError) setQuickQtyError('');
              }}
              placeholder={
                quickAdjust?.type === 'IN'
                  ? `ระบุจำนวนที่รับเข้า (${quickAdjust?.product.unit})`
                  : quickAdjust?.type === 'OUT'
                  ? `ระบุจำนวนที่เบิกออก (${quickAdjust?.product.unit})`
                  : `ระบุจำนวนที่ต้องการปรับ (${quickAdjust?.product.unit})`
              }
              className="ks-input font-mono-num"
            />
            <FieldError message={quickQtyError} />
          </div>
          <div>
            <label className="block text-xs font-medium text-(--text-secondary) mb-1">
              หมายเหตุ / เลขบิล
            </label>
            <input
              type="text"
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              placeholder="ระบุเหตุผลหรือเลขที่ออเดอร์"
              className="ks-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-(--border-hairline)">
            <button
              type="button"
              disabled={quickAction.loading}
              onClick={() => setQuickAdjust(null)}
              className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={quickAction.loading}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {quickAction.loading && <Loader2 size={13} className="animate-spin" />}
              {quickAction.loading ? 'กำลังบันทึก...' : 'ยืนยันบันทึก'}
            </button>
          </div>
        </form>
      </Modal>

      <DeleteDialog
        open={Boolean(deleteTarget)}
        payload={deleteTarget}
        loading={deleteAction.loading}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async (payload) => {
          await deleteAction.run(() => {
            deleteProduct(payload.id);
            setSelectedIds((prev) => {
              if (!prev.has(payload.id)) return prev;
              const next = new Set(prev);
              next.delete(payload.id);
              return next;
            });
          });
          setDeleteTarget(null);
        }}
      />

      <DeleteDialog
        open={bulkDeleteOpen}
        payload={bulkDeletePayload}
        loading={bulkDeleteAction.loading}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={async () => {
          await bulkDeleteAction.run(async () => {
            const res = await deleteProducts(Array.from(selectedIds));
            if (res.ok) {
              exitSelectionMode();
              setBulkDeleteOpen(false);
            }
          });
        }}
      />

      <ProductExcelImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
      />
    </div>
  );
};
