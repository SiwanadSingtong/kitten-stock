'use client';

import {
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Truck,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { TablePagination } from '@/components/data-display/TablePagination';
import { DeleteDialog, type DeleteDialogPayload } from '@/components/ui/DeleteDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { CardGridSkeleton, LoadingNotice } from '@/components/ui/LoadingState';
import { Modal } from '@/components/ui/Modal';
import { SearchInput } from '@/components/ui/SearchInput';
import { Tooltip } from '@/components/ui/Tooltip';
import { useInventory } from '@/context/InventoryContext';
import { formatNumber, getProductStockHealth } from '@/lib/format';
import { getDefaultPageSize } from '@/lib/inventorySearchApi';
import { useActionLoading } from '@/lib/useActionLoading';
import { useInventorySearch } from '@/lib/useInventorySearch';
import { type FieldErrors, supplierFormSchema, validateWithSchema } from '@/schemas';
import type { SupplierItem } from '@/types/inventory';

const COLLAPSED_PRODUCT_LIMIT = 3;

export const SuppliersView: React.FC = () => {
  const {
    activeInventory,
    activeInventoryId,
    isInitialized,
    authLoading,
    syncStatus,
    suppliers: allSuppliers,
    products,
    saveSupplier,
    deleteSupplier,
    showToast,
  } = useInventory();
  const [query, setQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [userPageSize, setUserPageSize] = useState<number | null>(null);
  const [expandedSuppliers, setExpandedSuppliers] = useState<Set<string>>(() => new Set());

  const effectivePageSize = userPageSize ?? getDefaultPageSize(allSuppliers.length);

  const {
    items: suppliers,
    total,
    totalPages,
    page: serverPage,
    hasData,
    isLoading,
  } = useInventorySearch<SupplierItem>({
    scope: 'suppliers',
    query,
    page: currentPage,
    limit: effectivePageSize,
  });
  const isInitialLoading =
    !isInitialized || authLoading || (!hasData && isLoading) || (syncStatus === 'syncing' && total === 0 && allSuppliers.length === 0);
  const isRefreshing = !isInitialLoading && (isLoading || syncStatus === 'syncing');

  useEffect(() => {
    setUserPageSize(null);
    setCurrentPage(1);
    setExpandedSuppliers(new Set());
  }, [activeInventoryId]);

  const toggleExpandSupplier = useCallback((supplierId: string) => {
    setExpandedSuppliers((prev) => {
      const next = new Set(prev);
      if (next.has(supplierId)) next.delete(supplierId);
      else next.add(supplierId);
      return next;
    });
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [query, effectivePageSize]);

  const safePage = total === 0 ? 1 : Math.min(serverPage, totalPages);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierItem | null>(null);
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [lineId, setLineId] = useState('');
  const [email, setEmail] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState('2');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [deleteTarget, setDeleteTarget] = useState<DeleteDialogPayload | null>(null);
  const saveAction = useActionLoading();
  const deleteAction = useActionLoading();

  const reorderBySupplier = useMemo(() => {
    const map = new Map<string, typeof products>();
    for (const p of products) {
      const h = getProductStockHealth(p);
      if (h !== 'low_stock' && h !== 'out_of_stock') continue;
      const key = p.supplierId || '__none';
      const arr = map.get(key) || [];
      arr.push(p);
      map.set(key, arr);
    }
    return map;
  }, [products]);

  const totalProductsBySupplier = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      if (!p.supplierId) continue;
      map.set(p.supplierId, (map.get(p.supplierId) || 0) + 1);
    }
    return map;
  }, [products]);

  const openModal = (item?: SupplierItem) => {
    setEditing(item || null);
    setName(item?.name || '');
    setContactName(item?.contactName || '');
    setPhone(item?.phone || '');
    setLineId(item?.lineId || '');
    setEmail(item?.email || '');
    setLeadTimeDays(item?.leadTimeDays !== undefined ? String(item.leadTimeDays) : '2');
    setNotes(item?.notes || '');
    setFieldErrors({});
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateWithSchema(supplierFormSchema, {
      name,
      contactName: contactName || undefined,
      phone: phone || undefined,
      lineId: lineId || undefined,
      email: email || undefined,
      leadTimeDays: leadTimeDays.trim() !== '' ? Number(leadTimeDays) : undefined,
      notes: notes || undefined,
    });
    if (!res.ok) {
      setFieldErrors(res.fieldErrors);
      return;
    }
    await saveAction.run(() => {
      saveSupplier({ id: editing?.id, ...res.data });
      setModalOpen(false);
    });
  };

  const copyReorderText = (supName: string, list: typeof products) => {
    const text = [
      `ใบสั่งเติมสินค้า — ${activeInventory?.name || 'Kitten Stock'}`,
      `ซัพพลายเออร์: ${supName}`,
      ...list.map((p, idx) => {
        const suggest = Math.max(p.minStock * 2 - p.stockQty, 5);
        return `${idx + 1}. [${p.sku}] ${p.name} — สั่ง ${suggest} ${p.unit} (คงเหลือ ${p.stockQty})`;
      }),
    ].join('\n');
    void navigator.clipboard.writeText(text);
    showToast(`คัดลอกรายการสั่งเติมของสำหรับ "${supName}" แล้ว`);
  };

  return (
    <div className="space-y-5 animate-ks-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">ซัพพลายเออร์ &amp; สั่งเติมของ</h1>
          <p className="text-xs text-(--text-secondary) mt-0.5">
            คู่ค้าของคลัง {activeInventory?.name} พร้อมสรุปรายการสินค้าที่ถึงจุดสั่งซื้อ
          </p>
        </div>

        <RoleGuard action="manage_suppliers">
          <button
            type="button"
            onClick={() => openModal()}
            className="ks-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Plus size={14} />
            เพิ่มซัพพลายเออร์
          </button>
        </RoleGuard>
      </div>

      <SearchInput
        value={query}
        onChange={setQuery}
        isLoading={isLoading}
        placeholder="ค้นหาชื่อร้าน, ผู้ติดต่อ, เบอร์โทร หรือ Line ID..."
      />

      {isInitialLoading ? (
        <CardGridSkeleton
          count={4}
          columnsClass="grid-cols-1 md:grid-cols-2 gap-4"
          message="กำลังโหลดข้อมูลซัพพลายเออร์..."
        />
      ) : suppliers.length === 0 ? (
        query.trim().length > 0 ? (
          <EmptyState
            variant="no-results"
            title="ไม่พบซัพพลายเออร์ตามคำค้นหา"
            description="ลองตรวจสอบตัวสะกด หรือล้างคำค้นหาเพื่อดูซัพพลายเออร์ทั้งหมด"
            action={
              <button
                type="button"
                onClick={() => setQuery('')}
                className="ks-btn-secondary px-3.5 py-1.5 text-xs"
              >
                ล้างคำค้นหา
              </button>
            }
          />
        ) : (
          <EmptyState
            variant="empty"
            title="ยังไม่มีข้อมูลซัพพลายเออร์ในคลังนี้"
            description="เพิ่มข้อมูลร้านค้าหรือผู้จัดจำหน่าย เพื่อผูกกับสินค้าและออกรายการสั่งเติมของได้รวดเร็ว"
            action={
              <RoleGuard action="manage_suppliers">
                <button
                  type="button"
                  onClick={() => openModal()}
                  className="ks-btn-primary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Plus size={14} />
                  เพิ่มซัพพลายเออร์แรก
                </button>
              </RoleGuard>
            }
          />
        )
      ) : (
        <div className="space-y-3">
          {isRefreshing && <LoadingNotice message="กำลังอัปเดตข้อมูลซัพพลายเออร์..." />}
          <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 items-start transition-opacity duration-150 ${isRefreshing ? 'opacity-70' : 'opacity-100'}`}>
          {suppliers.map((sup) => {
            const needReorder = reorderBySupplier.get(sup.id) || [];
            const linkedCount = totalProductsBySupplier.get(sup.id) || 0;
            const hasMore = needReorder.length > COLLAPSED_PRODUCT_LIMIT;
            const isExpanded = expandedSuppliers.has(sup.id);
            const visibleItems =
              !isExpanded && hasMore
                ? needReorder.slice(0, COLLAPSED_PRODUCT_LIMIT + 1)
                : needReorder;
            return (
              <div key={sup.id} className="ks-card p-4 flex flex-col justify-between gap-3.5">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm flex items-center gap-2">
                        <Truck size={15} className="text-(--text-muted)" />
                        {sup.name}
                      </div>
                      <div className="text-xs text-(--text-secondary) mt-0.5">
                        {sup.contactName || 'ไม่ระบุผู้ติดต่อ'}
                        {sup.leadTimeDays !== undefined ? ` · ส่งภายใน ${sup.leadTimeDays} วัน` : ''}
                        {linkedCount > 0 ? ` · ผูกอยู่ ${formatNumber(linkedCount)} SKU` : ''}
                      </div>
                    </div>
                    {needReorder.length > 0 && (
                      <span className="ks-badge ks-badge-warning shrink-0">
                        ต้องสั่งเติม {formatNumber(needReorder.length)} SKU
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 flex-wrap text-xs text-(--text-secondary) font-mono-num">
                    {sup.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone size={12} />
                        {sup.phone}
                      </span>
                    )}
                    {sup.lineId && <span>Line: {sup.lineId}</span>}
                    {sup.email && <span>{sup.email}</span>}
                  </div>

                  {sup.notes && (
                    <p className="text-xs text-(--text-muted)">{sup.notes}</p>
                  )}

                  {needReorder.length > 0 && (
                    <div className="rounded-lg border border-(--border-hairline) bg-(--bg-subtle) p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-(--text-secondary)">
                          รายการที่ใกล้หมด / หมดสต็อก ({formatNumber(needReorder.length)})
                        </span>
                        <button
                          type="button"
                          onClick={() => copyReorderText(sup.name, needReorder)}
                          className="ks-btn-ghost px-2 py-0.5 text-[11px] inline-flex items-center gap-1 shrink-0"
                        >
                          <Copy size={11} />
                          คัดลอกใบสั่งซื้อ
                        </button>
                      </div>

                      <div className="relative overflow-hidden">
                        <div
                          className={`space-y-1.5 ${
                            isExpanded && needReorder.length > 8
                              ? 'max-h-72 overflow-y-auto pr-1'
                              : ''
                          }`}
                        >
                          {visibleItems.map((p, idx) => {
                            const isPeekRow =
                              !isExpanded && hasMore && idx === COLLAPSED_PRODUCT_LIMIT;
                            return (
                              <div
                                key={p.id}
                                className={`flex items-center justify-between text-xs ${
                                  isPeekRow ? 'opacity-50 select-none' : ''
                                }`}
                              >
                                <span className="truncate">{p.name}</span>
                                <span className="font-mono-num text-(--pastel-rose-text) shrink-0 ml-2">
                                  เหลือ {formatNumber(p.stockQty)} / ขั้นต่ำ{' '}
                                  {formatNumber(p.minStock)}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        {!isExpanded && hasMore && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-8"
                            style={{
                              background:
                                'linear-gradient(to bottom, transparent 0%, var(--bg-subtle) 88%)',
                            }}
                          />
                        )}
                      </div>

                      {hasMore && (
                        <button
                          type="button"
                          onClick={() => toggleExpandSupplier(sup.id)}
                          aria-expanded={isExpanded}
                          className="w-full pt-1.5 mt-0.5 border-t border-(--border-hairline) flex items-center justify-center gap-1 text-[11px] font-medium text-(--text-secondary) hover:text-(--text-primary) transition-colors"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp size={13} />
                              ย่อรายการ
                            </>
                          ) : (
                            <>
                              <ChevronDown size={13} />
                              ดูทั้งหมดอีก {formatNumber(needReorder.length - COLLAPSED_PRODUCT_LIMIT)} รายการ (รวม {formatNumber(needReorder.length)})
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <RoleGuard action="manage_suppliers">
                  <div className="flex justify-end gap-1 pt-2 border-t border-(--border-hairline)">
                    <Tooltip content="แก้ไขซัพพลายเออร์">
                      <button
                        type="button"
                        onClick={() => openModal(sup)}
                        className="ks-btn-ghost p-1.5"
                        aria-label="แก้ไขซัพพลายเออร์"
                      >
                        <Pencil size={14} />
                      </button>
                    </Tooltip>
                    <Tooltip content="ลบซัพพลายเออร์">
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            id: sup.id,
                            name: sup.name,
                            entityLabel: 'ซัพพลายเออร์',
                            warning: 'สินค้าที่ผูกกับซัพพลายเออร์นี้จะถูกเปลี่ยนเป็นไม่ระบุซัพพลายเออร์',
                          })
                        }
                        className="ks-btn-ghost p-1.5 hover:text-(--pastel-rose-text)"
                        aria-label="ลบซัพพลายเออร์"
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
            itemLabel="ซัพพลายเออร์"
          />
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'แก้ไขข้อมูลซัพพลายเออร์' : 'เพิ่มซัพพลายเออร์ใหม่'}
        maxWidthClass="sm:max-w-xl"
        autoFocus={!editing}
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
              ข้อมูลคู่ค้า
            </div>
            <div>
              <FormLabel required>ชื่อร้านค้าส่ง / บริษัท</FormLabel>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น บจก. เพ็ทแคร์ ดิสทริบิวชั่น"
                className="ks-input"
              />
              <FieldError message={fieldErrors.name} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  ชื่อผู้ติดต่อ
                </label>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="ชื่อเซลส์ / ผู้ประสานงาน"
                  className="ks-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  เบอร์โทรศัพท์
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="08x-xxx-xxxx"
                  className="ks-input font-mono-num"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-(--border-hairline)">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
              ช่องทางติดต่อและระยะเวลาจัดส่ง
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  Line ID
                </label>
                <input
                  type="text"
                  value={lineId}
                  onChange={(e) => setLineId(e.target.value)}
                  placeholder="@lineid"
                  className="ks-input font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  อีเมล
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="sales@company.com"
                  className="ks-input"
                />
                <FieldError message={fieldErrors.email} />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  Lead Time (วัน)
                </label>
                <input
                  type="number"
                  min={0}
                  value={leadTimeDays}
                  onChange={(e) => setLeadTimeDays(e.target.value)}
                  placeholder="2"
                  className="ks-input font-mono-num"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-(--border-hairline)">
            <label className="block text-xs font-medium text-(--text-secondary) mb-1">
              หมายเหตุ / เงื่อนไขสั่งซื้อ
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="เช่น ขั้นต่ำในการสั่งซื้อ รอบจัดส่ง หรือเครดิตเทอม"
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
              {saveAction.loading ? 'กำลังบันทึก...' : 'บันทึกข้อมูลคู่ค้า'}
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
            deleteSupplier(payload.id);
          });
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
