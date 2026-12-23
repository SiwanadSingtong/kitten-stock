'use client';

import { Loader2, MapPin, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { DeleteDialog, type DeleteDialogPayload } from '@/components/ui/DeleteDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { CardGridSkeleton } from '@/components/ui/LoadingState';
import { Modal } from '@/components/ui/Modal';
import { Tooltip } from '@/components/ui/Tooltip';
import { useInventory } from '@/context/InventoryContext';
import { formatNumber, getCategoryBadgeProps } from '@/lib/format';
import { useActionLoading } from '@/lib/useActionLoading';
import {
  categoryFormSchema,
  type FieldErrors,
  validateWithSchema,
  warehouseFormSchema,
} from '@/schemas';
import type { CategoryColor, CategoryItem, WarehouseLocation } from '@/types/inventory';

export const CategoriesView: React.FC = () => {
  const {
    activeInventory,
    isInitialized,
    authLoading,
    syncStatus,
    categories,
    warehouses,
    warehouseStocks,
    products,
    saveCategory,
    deleteCategory,
    saveWarehouse,
    deleteWarehouse,
  } = useInventory();
  const isInitialLoading =
    !isInitialized ||
    authLoading ||
    (syncStatus === 'syncing' && categories.length === 0 && warehouses.length === 0);

  // Category Modal State
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryItem | null>(null);
  const [catName, setCatName] = useState('');
  const [catCode, setCatCode] = useState('');
  const [catColor, setCatColor] = useState<CategoryColor>('sage');
  const [catDesc, setCatDesc] = useState('');
  const [catErrors, setCatErrors] = useState<FieldErrors>({});

  // Delete Confirmation Dialog
  const [deleteTarget, setDeleteTarget] = useState<
    DeleteDialogPayload<{ kind: 'category' | 'warehouse' }> | null
  >(null);
  const catSaveAction = useActionLoading();
  const whSaveAction = useActionLoading();
  const deleteAction = useActionLoading();

  // Warehouse Modal State
  const [whModalOpen, setWhModalOpen] = useState(false);
  const [editingWh, setEditingWh] = useState<WarehouseLocation | null>(null);
  const [whName, setWhName] = useState('');
  const [whCode, setWhCode] = useState('');
  const [whAddress, setWhAddress] = useState('');
  const [whDefault, setWhDefault] = useState(false);
  const [whErrors, setWhErrors] = useState<FieldErrors>({});

  const catCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      if (p.categoryId) map.set(p.categoryId, (map.get(p.categoryId) || 0) + 1);
    }
    return map;
  }, [products]);

  const whStatsMap = useMemo(() => {
    const skuSets = new Map<string, Set<string>>();
    const qtyTotals = new Map<string, number>();
    const productsWithLedger = new Set(warehouseStocks.map((ws) => ws.productId));

    for (const ws of warehouseStocks) {
      if (ws.stockQty !== 0) {
        if (!skuSets.has(ws.warehouseId)) skuSets.set(ws.warehouseId, new Set());
        skuSets.get(ws.warehouseId)!.add(ws.productId);
        qtyTotals.set(ws.warehouseId, (qtyTotals.get(ws.warehouseId) || 0) + ws.stockQty);
      }
    }
    for (const p of products) {
      if (!productsWithLedger.has(p.id) && p.warehouseId && p.stockQty !== 0) {
        if (!skuSets.has(p.warehouseId)) skuSets.set(p.warehouseId, new Set());
        skuSets.get(p.warehouseId)!.add(p.id);
        qtyTotals.set(p.warehouseId, (qtyTotals.get(p.warehouseId) || 0) + p.stockQty);
      }
    }
    return { skuSets, qtyTotals };
  }, [products, warehouseStocks]);

  const openCatModal = (item?: CategoryItem) => {
    setEditingCat(item || null);
    setCatName(item?.name || '');
    setCatCode(item?.code || '');
    setCatColor(item?.color || 'sage');
    setCatDesc(item?.description || '');
    setCatErrors({});
    setCatModalOpen(true);
  };

  const handleSaveCat = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateWithSchema(categoryFormSchema, {
      name: catName,
      code: catCode.toUpperCase(),
      color: catColor,
      description: catDesc || undefined,
    });
    if (!res.ok) {
      setCatErrors(res.fieldErrors);
      return;
    }
    await catSaveAction.run(() => {
      saveCategory({ id: editingCat?.id, ...res.data });
      setCatModalOpen(false);
    });
  };

  const openWhModal = (item?: WarehouseLocation) => {
    setEditingWh(item || null);
    setWhName(item?.name || '');
    setWhCode(item?.code || '');
    setWhAddress(item?.address || '');
    setWhDefault(Boolean(item?.isDefault));
    setWhErrors({});
    setWhModalOpen(true);
  };

  const handleSaveWh = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateWithSchema(warehouseFormSchema, {
      name: whName,
      code: whCode.toUpperCase(),
      address: whAddress || undefined,
      isDefault: whDefault,
    });
    if (!res.ok) {
      setWhErrors(res.fieldErrors);
      return;
    }
    await whSaveAction.run(() => {
      saveWarehouse({ id: editingWh?.id, ...res.data });
      setWhModalOpen(false);
    });
  };

  return (
    <div className="space-y-6 animate-ks-enter">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">หมวดหมู่ &amp; จุดจัดเก็บ</h1>
        <p className="text-xs text-(--text-secondary) mt-0.5">
          จัดระเบียบสินค้าและโซนวางของภายในคลัง {activeInventory?.name}
        </p>
      </div>

      {/* Categories Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold inline-flex items-center gap-2">
            <Tags size={15} />
            หมวดหมู่สินค้า ({categories.length})
          </h2>
          <RoleGuard action="manage_categories">
            <button
              type="button"
              onClick={() => openCatModal()}
              className="ks-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <Plus size={13} />
              เพิ่มหมวดหมู่
            </button>
          </RoleGuard>
        </div>

        {isInitialLoading ? (
          <CardGridSkeleton
            count={3}
            message="กำลังโหลดหมวดหมู่สินค้า..."
          />
        ) : categories.length === 0 ? (
          <EmptyState
            variant="empty"
            title="ยังไม่มีหมวดหมู่สินค้าในคลังนี้"
            description="สร้างหมวดหมู่เพื่อจัดกลุ่มสินค้าและดูสัดส่วนมูลค่าสต็อกได้ง่ายขึ้น"
            action={
              <RoleGuard action="manage_categories">
                <button
                  type="button"
                  onClick={() => openCatModal()}
                  className="ks-btn-primary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Plus size={13} />
                  เพิ่มหมวดหมู่แรก
                </button>
              </RoleGuard>
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {categories.map((cat) => {
              const badge = getCategoryBadgeProps(cat.color);
              return (
                <div key={cat.id} className="ks-card p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={badge.className} style={badge.style}>
                        {cat.code}
                      </span>
                      <span className="text-[11px] font-mono-num text-(--text-muted)">
                        {catCountMap.get(cat.id) || 0} SKU
                      </span>
                    </div>
                    <div className="mt-2 font-semibold text-sm">{cat.name}</div>
                    {cat.description && (
                      <p className="mt-0.5 text-xs text-(--text-secondary)">{cat.description}</p>
                    )}
                  </div>

                  <RoleGuard action="manage_categories">
                    <div className="flex justify-end gap-1 pt-2 border-t border-(--border-hairline)">
                      <Tooltip content="แก้ไขหมวดหมู่">
                        <button
                          type="button"
                          onClick={() => openCatModal(cat)}
                          className="ks-btn-ghost p-1.5"
                          aria-label="แก้ไขหมวดหมู่"
                        >
                          <Pencil size={14} />
                        </button>
                      </Tooltip>
                      <Tooltip content="ลบหมวดหมู่">
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              id: cat.id,
                              name: cat.name,
                              entityLabel: 'หมวดหมู่',
                              warning: 'สินค้าที่อยู่ในหมวดหมู่นี้จะถูกเปลี่ยนเป็นไม่ระบุหมวดหมู่',
                              data: { kind: 'category' },
                            })
                          }
                          className="ks-btn-ghost p-1.5 hover:text-(--pastel-rose-text)"
                          aria-label="ลบหมวดหมู่"
                        >
                          <Trash2 size={14} />
                        </button>
                      </Tooltip>
                    </div>
                  </RoleGuard>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Warehouses / Storage Zones Section */}
      <section className="space-y-3 pt-2 border-t border-(--border-hairline)">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold inline-flex items-center gap-2">
            <MapPin size={15} />
            จุดจัดเก็บ / โซนวางสินค้า ({warehouses.length})
          </h2>
          <RoleGuard action="manage_categories">
            <button
              type="button"
              onClick={() => openWhModal()}
              className="ks-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <Plus size={13} />
              เพิ่มจุดจัดเก็บ
            </button>
          </RoleGuard>
        </div>

        {isInitialLoading ? (
          <CardGridSkeleton
            count={3}
            message="กำลังโหลดจุดจัดเก็บ..."
          />
        ) : warehouses.length === 0 ? (
          <EmptyState
            variant="empty"
            title="ยังไม่มีจุดจัดเก็บสินค้าในคลังนี้"
            description="เพิ่มจุดจัดเก็บหรือโซนวางสินค้า เพื่อแยกยอดสต็อกและโอนย้ายข้ามจุดได้"
            action={
              <RoleGuard action="manage_categories">
                <button
                  type="button"
                  onClick={() => openWhModal()}
                  className="ks-btn-secondary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Plus size={13} />
                  เพิ่มจุดจัดเก็บแรก
                </button>
              </RoleGuard>
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {warehouses.map((wh) => (
              <div key={wh.id} className="ks-card p-4 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-xs font-semibold px-2 py-0.5 rounded bg-(--bg-active)">
                      {wh.code}
                    </span>
                    <span className="text-[11px] font-mono-num text-(--text-muted)">
                      {whStatsMap.skuSets.get(wh.id)?.size || 0} SKU ·{' '}
                      {formatNumber(whStatsMap.qtyTotals.get(wh.id) || 0)} หน่วย
                    </span>
                  </div>
                  <div className="mt-2 font-semibold text-sm flex items-center gap-2">
                    {wh.name}
                    {wh.isDefault && <span className="ks-badge ks-badge-info">ค่าเริ่มต้น</span>}
                  </div>
                  {wh.address && (
                    <p className="mt-0.5 text-xs text-(--text-secondary)">{wh.address}</p>
                  )}
                </div>

                <RoleGuard action="manage_categories">
                  <div className="flex justify-end gap-1 pt-2 border-t border-(--border-hairline)">
                    <Tooltip content="แก้ไขจุดจัดเก็บ">
                      <button
                        type="button"
                        onClick={() => openWhModal(wh)}
                        className="ks-btn-ghost p-1.5"
                        aria-label="แก้ไขจุดจัดเก็บ"
                      >
                        <Pencil size={14} />
                      </button>
                    </Tooltip>
                    <Tooltip content="ลบจุดจัดเก็บ">
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            id: wh.id,
                            name: wh.name,
                            entityLabel: 'จุดจัดเก็บ',
                            warning: 'สินค้าที่อยู่ในจุดจัดเก็บนี้จะถูกเปลี่ยนเป็นไม่ระบุจุดจัดเก็บ',
                            data: { kind: 'warehouse' },
                          })
                        }
                        className="ks-btn-ghost p-1.5 hover:text-(--pastel-rose-text)"
                        aria-label="ลบจุดจัดเก็บ"
                      >
                        <Trash2 size={14} />
                      </button>
                    </Tooltip>
                  </div>
                </RoleGuard>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'แก้ไขหมวดหมู่สินค้า' : 'เพิ่มหมวดหมู่สินค้า'}
        autoFocus={!editingCat}
      >
        <form onSubmit={handleSaveCat} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <FormLabel required>ชื่อหมวดหมู่</FormLabel>
              <input
                type="text"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                className="ks-input"
              />
              <FieldError message={catErrors.name} />
            </div>
            <div>
              <FormLabel required>รหัสย่อ</FormLabel>
              <input
                type="text"
                value={catCode}
                onChange={(e) => setCatCode(e.target.value.toUpperCase())}
                placeholder="FOOD"
                className="ks-input font-mono-num uppercase"
              />
              <FieldError message={catErrors.code} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-(--text-secondary) mb-1.5">
              สีป้ายหมวดหมู่
            </label>
            <ColorPicker
              value={catColor}
              onChange={setCatColor}
              previewLabel={catCode || catName || 'ตัวอย่างป้ายสี'}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-(--text-secondary) mb-1">
              คำอธิบาย
            </label>
            <input
              type="text"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              className="ks-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-(--border-hairline)">
            <button
              type="button"
              disabled={catSaveAction.loading}
              onClick={() => setCatModalOpen(false)}
              className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={catSaveAction.loading}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {catSaveAction.loading && <Loader2 size={13} className="animate-spin" />}
              {catSaveAction.loading ? 'กำลังบันทึก...' : 'บันทึกหมวดหมู่'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Warehouse Modal */}
      <Modal
        open={whModalOpen}
        onClose={() => setWhModalOpen(false)}
        title={editingWh ? 'แก้ไขจุดจัดเก็บ' : 'เพิ่มจุดจัดเก็บ / โซนใหม่'}
        autoFocus={!editingWh}
      >
        <form onSubmit={handleSaveWh} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <FormLabel required>ชื่อจุดจัดเก็บ</FormLabel>
              <input
                type="text"
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                className="ks-input"
              />
              <FieldError message={whErrors.name} />
            </div>
            <div>
              <FormLabel required>รหัสโซน</FormLabel>
              <input
                type="text"
                value={whCode}
                onChange={(e) => setWhCode(e.target.value.toUpperCase())}
                placeholder="ZONE-C"
                className="ks-input font-mono-num uppercase"
              />
              <FieldError message={whErrors.code} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-(--text-secondary) mb-1">
              ตำแหน่ง / รายละเอียด
            </label>
            <input
              type="text"
              value={whAddress}
              onChange={(e) => setWhAddress(e.target.value)}
              className="ks-input"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={whDefault}
              onChange={(e) => setWhDefault(e.target.checked)}
              className="h-4 w-4 rounded accent-(--text-primary)"
            />
            ตั้งเป็นจุดจัดเก็บค่าเริ่มต้นเมื่อเพิ่มสินค้าใหม่
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-(--border-hairline)">
            <button
              type="button"
              disabled={whSaveAction.loading}
              onClick={() => setWhModalOpen(false)}
              className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={whSaveAction.loading}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {whSaveAction.loading && <Loader2 size={13} className="animate-spin" />}
              {whSaveAction.loading ? 'กำลังบันทึก...' : 'บันทึกจุดจัดเก็บ'}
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
            if (payload.data?.kind === 'warehouse') {
              deleteWarehouse(payload.id);
            } else {
              deleteCategory(payload.id);
            }
          });
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
