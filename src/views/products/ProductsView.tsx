'use client';

import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { DataTable } from '@/components/data-display/DataTable';
import { DeleteDialog, type DeleteDialogPayload } from '@/components/ui/DeleteDialog';
import { FieldError } from '@/components/ui/FieldError';
import { Modal } from '@/components/ui/Modal';
import { QuickAddSelect } from '@/components/ui/QuickAddSelect';
import { SearchInput } from '@/components/ui/SearchInput';
import { Tooltip } from '@/components/ui/Tooltip';
import { ViewModeToggle } from '@/components/ui/ViewModeToggle';
import { useInventory } from '@/context/InventoryContext';
import {
  downloadCsv,
  formatCurrency,
  formatNumber,
  generateSku,
  getCategoryBadgeProps,
  getProductStockHealth,
  getRandomCategoryColor,
  getTodayDateString,
  STOCK_HEALTH_META,
} from '@/lib/format';
import { canPerformAction } from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';
import { useHotkeyN } from '@/lib/useHotkeyN';
import { useInventorySearch } from '@/lib/useInventorySearch';
import { type FieldErrors, productFormSchema, validateWithSchema } from '@/schemas';
import type { ProductItem, ProductStatus, ViewMode } from '@/types/inventory';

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
    currentMembership,
    categories,
    warehouses,
    suppliers,
    saveProduct,
    deleteProduct,
    saveCategory,
    saveWarehouse,
    saveSupplier,
    recordStockMovement,
    showToast,
  } = useInventory();

  const [query, setQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterCat, setFilterCat] = useState<string>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  const { items, isLoading } = useInventorySearch<ProductItem>({
    scope: 'products',
    query,
    category: filterCat,
    status: filterStatus,
  });

  const canManage = canPerformAction(currentMembership, 'manage_products');
  const canViewCost = canPerformAction(currentMembership, 'view_cost_price');
  const canManageCategories = canPerformAction(currentMembership, 'manage_categories');
  const canManageSuppliers = canPerformAction(currentMembership, 'manage_suppliers');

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
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [stockQty, setStockQty] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [binLocation, setBinLocation] = useState('');
  const [status, setStatus] = useState<ProductStatus>('active');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  // Quick IN/OUT Modal
  const [quickAdjust, setQuickAdjust] = useState<{ product: ProductItem; type: 'IN' | 'OUT' } | null>(
    null
  );
  const [quickQty, setQuickQty] = useState('');
  const [quickNote, setQuickNote] = useState('');

  // Delete Confirmation Dialog
  const [deleteTarget, setDeleteTarget] = useState<DeleteDialogPayload | null>(null);
  const saveAction = useActionLoading();
  const quickAction = useActionLoading();
  const deleteAction = useActionLoading();

  const openQuickAdjust = (product: ProductItem, type: 'IN' | 'OUT') => {
    setQuickQty('');
    setQuickNote('');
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
    setCostPrice('');
    setSellingPrice('');
    setStockQty('0');
    setMinStock(String(activeInventory?.defaultMinStock ?? 5));
    setBinLocation('');
    setStatus('active');
    setNotes('');
    setFieldErrors({});
    setModalOpen(true);
  }, [canManage, categories, warehouses, suppliers, activeInventory?.defaultMinStock]);

  useHotkeyN(!modalOpen && !quickAdjust && canManage, openCreateModal);

  const openEditModal = (item: ProductItem) => {
    setEditing(item);
    setSku(item.sku);
    setBarcode(item.barcode || '');
    setName(item.name);
    setCategoryId(item.categoryId || '');
    setWarehouseId(item.warehouseId || '');
    setSupplierId(item.supplierId || '');
    setUnit(item.unit);
    setCostPrice(String(item.costPrice));
    setSellingPrice(String(item.sellingPrice));
    setStockQty(String(item.stockQty));
    setMinStock(String(item.minStock));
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
      costPrice: costPrice.trim() === '' ? 0 : Number(costPrice),
      sellingPrice: sellingPrice.trim() === '' ? 0 : Number(sellingPrice),
      stockQty: stockQty.trim() === '' ? 0 : Number(stockQty),
      minStock: minStock.trim() === '' ? 0 : Number(minStock),
      binLocation: binLocation || undefined,
      status,
      notes: notes || undefined,
    });
    if (!res.ok) {
      setFieldErrors(res.fieldErrors);
      showToast(res.firstError);
      return;
    }

    await saveAction.run(() => {
      const saved = saveProduct({
        id: editing?.id,
        ...res.data,
      });
      if (!saved.ok) {
        setFieldErrors({ sku: saved.error || 'บันทึกไม่สำเร็จ' });
        showToast(saved.error || 'บันทึกไม่สำเร็จ');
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
      showToast('กรุณาระบุจำนวนเต็มที่มากกว่า 0');
      return;
    }
    await quickAction.run(() => {
      const res = recordStockMovement({
        productId: quickAdjust.product.id,
        type: quickAdjust.type,
        quantity: qty,
        note: quickNote || undefined,
        movementDate: getTodayDateString(),
      });
      if (!res.ok) {
        showToast(res.error || 'ไม่สามารถบันทึกรายการได้');
        return;
      }
      setQuickAdjust(null);
      setQuickQty('');
      setQuickNote('');
    });
  };

  const handleExportCsv = () => {
    const headers = [
      'SKU',
      'ชื่อสินค้า',
      'หมวดหมู่',
      'จุดจัดเก็บ',
      'คงเหลือ',
      'ขั้นต่ำ',
      'หน่วย',
      ...(canViewCost ? ['ราคาทุน'] : []),
      'ราคาขาย',
      'สถานะ',
    ];
    const rows = items.map((p) => [
      p.sku,
      p.name,
      catMap.get(p.categoryId || '')?.name || '-',
      whMap.get(p.warehouseId || '')?.name || '-',
      p.stockQty,
      p.minStock,
      p.unit,
      ...(canViewCost ? [p.costPrice] : []),
      p.sellingPrice,
      STOCK_HEALTH_META[getProductStockHealth(p)].label,
    ]);
    downloadCsv(`kitten-stock-products-${getTodayDateString()}.csv`, headers, rows);
    showToast('ส่งออกไฟล์ CSV รายการสินค้าแล้ว');
  };

  return (
    <div className="space-y-5 animate-ks-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">รายการสินค้า &amp; SKU</h1>
          <p className="text-xs text-(--text-secondary) mt-0.5">
            คลัง {activeInventory?.name} · แสดง {items.length} รายการ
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
        </div>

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
      </div>

      {/* Empty State */}
      {items.length === 0 ? (
        <div className="ks-card p-10 text-center space-y-2">
          <p className="text-sm font-medium">ไม่พบรายการสินค้าตามเงื่อนไขที่เลือก</p>
          <p className="text-xs text-(--text-muted)">
            ลองล้างคำค้นหา หรือกดปุ่ม &quot;เพิ่มสินค้า&quot; เพื่อสร้าง SKU ใหม่ในคลังนี้
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table View */}
          {viewMode === 'table' && (
            <DataTable
              headers={[
                { label: 'สินค้า / SKU' },
                { label: 'หมวดหมู่ & จุดเก็บ' },
                { label: 'คงเหลือ', align: 'right' },
                ...(canViewCost ? [{ label: 'ทุน / ขาย', align: 'right' as const }] : [{ label: 'ราคาขาย', align: 'right' as const }]),
                { label: 'สถานะ' },
                { label: 'จัดการ', align: 'right' },
              ]}
            >
              {items.map((item) => {
                const cat = catMap.get(item.categoryId || '');
                const wh = whMap.get(item.warehouseId || '');
                const health = STOCK_HEALTH_META[getProductStockHealth(item)];
                return (
                  <tr key={item.id} className="hover:bg-(--bg-subtle) transition-colors">
                    <td className="px-4 py-3">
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
                        {wh?.name || '-'}
                        {item.binLocation ? ` · ช่อง ${item.binLocation}` : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      <div className="font-semibold text-(--text-primary)">
                        {formatNumber(item.stockQty)}{' '}
                        <span className="text-xs font-normal text-(--text-muted)">{item.unit}</span>
                      </div>
                      <div className="text-[11px] text-(--text-muted)">
                        ขั้นต่ำ {formatNumber(item.minStock)}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono-num">
                      <div className="font-medium">{formatCurrency(item.sellingPrice)}</div>
                      {canViewCost && (
                        <div className="text-[11px] text-(--text-muted)">
                          ทุน {formatCurrency(item.costPrice)}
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
          <div
            className={`${
              viewMode === 'table' ? 'grid md:hidden' : 'grid'
            } grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5`}
          >
            {items.map((item) => {
              const cat = catMap.get(item.categoryId || '');
              const health = STOCK_HEALTH_META[getProductStockHealth(item)];
              return (
                <div key={item.id} className="ks-card ks-card-interactive p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono-num text-[11px] text-(--text-muted)">
                        {item.sku}
                      </span>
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

                  <div className="pt-3 border-t border-(--border-hairline) flex items-end justify-between gap-2">
                    <div className="font-mono-num">
                      <div className="text-lg font-semibold leading-none">
                        {formatNumber(item.stockQty)}{' '}
                        <span className="text-xs font-normal text-(--text-muted)">{item.unit}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-(--text-muted)">
                        ขาย {formatCurrency(item.sellingPrice)}
                        {canViewCost ? ` · ทุน ${formatCurrency(item.costPrice)}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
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
              <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                ชื่อสินค้า *
              </label>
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
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  รหัสสินค้า (SKU) *
                </label>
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

          {/* Section 3: Pricing & Stock */}
          <div className="space-y-3 pt-4 border-t border-(--border-hairline)">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
              ราคาและสต็อก
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  ราคาทุน (฿)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                  placeholder="0.00"
                  className="ks-input font-mono-num"
                />
                <FieldError message={fieldErrors.costPrice} />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  ราคาขาย (฿)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="0.00"
                  className="ks-input font-mono-num"
                />
                <FieldError message={fieldErrors.sellingPrice} />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  {editing ? 'ยอดคงเหลือ' : 'ยอดตั้งต้น'}
                </label>
                <input
                  type="number"
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                  placeholder="0"
                  className="ks-input font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  จุดสั่งซื้อขั้นต่ำ
                </label>
                <input
                  type="number"
                  min={0}
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  placeholder="5"
                  className="ks-input font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  หน่วยนับ *
                </label>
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

      {/* Quick IN / OUT Modal */}
      <Modal
        open={Boolean(quickAdjust)}
        onClose={() => setQuickAdjust(null)}
        title={quickAdjust?.type === 'IN' ? 'รับสินค้าเข้าด่วน (+IN)' : 'เบิก/ขายสินค้าออกด่วน (-OUT)'}
        subtitle={
          quickAdjust
            ? `${quickAdjust.product.sku} · ${quickAdjust.product.name} (คงเหลือ ${quickAdjust.product.stockQty} ${quickAdjust.product.unit})`
            : undefined
        }
      >
        <form onSubmit={handleQuickAdjust} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-(--text-secondary) mb-1">
              จำนวน ({quickAdjust?.product.unit}) *
            </label>
            <input
              type="number"
              min={1}
              autoFocus
              value={quickQty}
              onChange={(e) => setQuickQty(e.target.value)}
              placeholder={
                quickAdjust?.type === 'IN'
                  ? `ระบุจำนวนที่รับเข้า (${quickAdjust?.product.unit})`
                  : `ระบุจำนวนที่เบิกออก (${quickAdjust?.product.unit})`
              }
              className="ks-input font-mono-num"
            />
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
          });
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
