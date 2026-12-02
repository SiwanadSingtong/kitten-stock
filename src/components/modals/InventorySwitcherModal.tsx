'use client';

import {
  Building2,
  Check,
  KeyRound,
  Loader2,
  Package,
  Plus,
  Share2,
  Users,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { Modal } from '@/components/ui/Modal';
import { Tooltip } from '@/components/ui/Tooltip';
import { useInventory } from '@/context/InventoryContext';
import { normalizeUsername } from '@/lib/supabase';
import { countEnabledPermissions, ROLE_META } from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';
import { type FieldErrors, inventoryWorkspaceSchema, validateWithSchema } from '@/schemas';
import { JoinByCodePanel } from './JoinByCodePanel';
import { PendingInvitationsList } from './PendingInvitationsList';

export const InventorySwitcherModal: React.FC = () => {
  const {
    inventorySwitcherOpen,
    setInventorySwitcherOpen,
    inventories,
    activeInventoryId,
    selectInventory,
    createInventory,
    canUseInvites,
    pendingJoinCode,
    setPendingJoinCode,
    refreshMyPendingInvitations,
    store,
    authUser,
  } = useInventory();

  const [mode, setMode] = useState<'list' | 'create' | 'join'>('list');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [defaultMinStock, setDefaultMinStock] = useState('5');
  const [allowNegativeStock, setAllowNegativeStock] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  useEffect(() => {
    if (!inventorySwitcherOpen) return;
    if (canUseInvites) {
      void refreshMyPendingInvitations();
    }
  }, [canUseInvites, inventorySwitcherOpen, refreshMyPendingInvitations]);

  const effectiveMode = pendingJoinCode ? 'join' : mode;

  const currentUserId = authUser?.id || 'local-owner';
  const currentUsername = normalizeUsername(authUser?.username || 'kitten_owner');

  const { ownedList, sharedList } = useMemo(() => {
    const owned = inventories.filter(
      (inv) =>
        inv.ownerId === currentUserId ||
        normalizeUsername(inv.ownerUsername) === currentUsername
    );
    const shared = inventories.filter(
      (inv) =>
        inv.ownerId !== currentUserId &&
        normalizeUsername(inv.ownerUsername) !== currentUsername
    );
    return { ownedList: owned, sharedList: shared };
  }, [inventories, currentUserId, currentUsername]);

  const createAction = useActionLoading();

  const handleClose = () => {
    setMode('list');
    if (pendingJoinCode) setPendingJoinCode(null);
    setFieldErrors({});
    setInventorySwitcherOpen(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateWithSchema(inventoryWorkspaceSchema, {
      name,
      code,
      description: description || undefined,
      currency: 'THB',
      allowNegativeStock,
      defaultMinStock: defaultMinStock.trim() === '' ? 5 : Number(defaultMinStock),
    });
    if (!res.ok) {
      setFieldErrors(res.fieldErrors);
      return;
    }
    await createAction.run(() => {
      const created = createInventory(res.data);
      if (created.ok) {
        setMode('list');
        setName('');
        setCode('');
        setDescription('');
        setDefaultMinStock('5');
        setAllowNegativeStock(false);
        setFieldErrors({});
        setInventorySwitcherOpen(false);
      }
    });
  };

  const renderInventoryCard = (inv: (typeof inventories)[number], isShared: boolean) => {
    const isActive = inv.id === activeInventoryId;
    const skuCount = store.products.filter((p) => p.inventoryId === inv.id).length;
    const members = store.members.filter((m) => m.inventoryId === inv.id);
    const myMember = members.find(
      (m) =>
        m.userId === currentUserId ||
        normalizeUsername(m.username) === currentUsername
    );
    const role = myMember?.role || (isShared ? 'viewer' : 'owner');
    const roleMeta = ROLE_META[role];
    const permCount = myMember ? countEnabledPermissions(myMember.permissions) : 10;

    return (
      <button
        key={inv.id}
        type="button"
        onClick={() => selectInventory(inv.id)}
        className={`w-full text-left rounded-[10px] border p-3.5 transition-colors ${
          isActive
            ? 'border-(--text-primary) bg-(--bg-subtle)'
            : 'border-(--border-hairline) bg-(--bg-surface) hover:border-(--border-strong) hover:bg-(--bg-hover)'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm text-(--text-primary) truncate">
                {inv.name}
              </span>
              <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-(--bg-active) text-(--text-secondary)">
                {inv.code}
              </span>
              {isActive && (
                <span className="ks-badge ks-badge-positive">
                  <Check size={11} />
                  กำลังใช้งาน
                </span>
              )}
            </div>

            {inv.description && (
              <p className="mt-1 text-xs text-(--text-secondary) line-clamp-1">
                {inv.description}
              </p>
            )}

            <div className="mt-2.5 flex items-center gap-3 flex-wrap text-[11.5px] text-(--text-muted)">
              <span className={`ks-badge ${roleMeta.badgeClass}`}>{roleMeta.label}</span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                <Package size={12} />
                {skuCount} SKU
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                <Users size={12} />
                {members.length} สมาชิก
              </span>
              {isShared && (
                <span>เจ้าของ: @{inv.ownerUsername} · สิทธิ์ {permCount}/10</span>
              )}
            </div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <Modal
      open={inventorySwitcherOpen}
      onClose={handleClose}
      title={
        effectiveMode === 'create'
          ? 'สร้างคลังสินค้าใหม่'
          : effectiveMode === 'join'
          ? 'เข้าร่วมคลังด้วยโค้ดเชิญ'
          : 'เลือกคลังสินค้า (Switch Inventory)'
      }
      subtitle={
        effectiveMode === 'create'
          ? 'แยกสต็อกสินค้า หมวดหมู่ และสิทธิ์สมาชิกเป็นอิสระจากคลังอื่น'
          : effectiveMode === 'join'
          ? 'กรอกโค้ด KTN-XXXX-XXXX เพื่อตรวจสอบสิทธิ์และเข้าร่วมคลังของทีม'
          : 'สลับระหว่างคลังของคุณเองและคลังที่ผู้ใช้อื่นเชิญคุณเข้าร่วม'
      }
      maxWidthClass="sm:max-w-xl"
    >
      {effectiveMode === 'create' ? (
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <FormLabel required>ชื่อคลังสินค้า</FormLabel>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น คลังสาขาสีลม, คลังไลฟ์สด TikTok"
                className="ks-input"
              />
              <FieldError message={fieldErrors.name} />
            </div>
            <div>
              <FormLabel required>รหัสคลัง</FormLabel>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="เช่น BKK-02"
                className="ks-input font-mono-num uppercase"
              />
              <FieldError message={fieldErrors.code} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-(--text-secondary) mb-1">
              คำอธิบายคลัง
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="ระบุวัตถุประสงค์หรือสาขาที่ดูแล"
              className="ks-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                จุดแจ้งเตือนสินค้าใกล้หมดเริ่มต้น (ชิ้น)
              </label>
              <input
                type="number"
                min={0}
                value={defaultMinStock}
                onChange={(e) => setDefaultMinStock(e.target.value)}
                className="ks-input font-mono-num"
              />
              <FieldError message={fieldErrors.defaultMinStock} />
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs text-(--text-primary)">
                <input
                  type="checkbox"
                  checked={allowNegativeStock}
                  onChange={(e) => setAllowNegativeStock(e.target.checked)}
                  className="h-4 w-4 rounded accent-(--text-primary)"
                />
                อนุญาตให้เบิกสต็อกติดลบได้
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-(--border-hairline)">
            <button
              type="button"
              disabled={createAction.loading}
              onClick={() => {
                setMode('list');
                setFieldErrors({});
              }}
              className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
            >
              ย้อนกลับ
            </button>
            <button
              type="submit"
              disabled={createAction.loading}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {createAction.loading && <Loader2 size={13} className="animate-spin" />}
              {createAction.loading ? 'กำลังสร้างคลัง...' : 'สร้างคลังและสลับใช้งานทันที'}
            </button>
          </div>
        </form>
      ) : effectiveMode === 'join' ? (
        <JoinByCodePanel
          key={pendingJoinCode || 'join-panel'}
          initialCode={pendingJoinCode || ''}
          autoPreviewOnMount={Boolean(pendingJoinCode)}
          onCancel={() => {
            setPendingJoinCode(null);
            setMode('list');
          }}
          onJoined={() => {
            setPendingJoinCode(null);
            setMode('list');
            setInventorySwitcherOpen(false);
          }}
        />
      ) : (
        <div className="space-y-5">
          {/* Pending Direct Invitations waiting for response */}
          <PendingInvitationsList />

          {/* Owned Inventories */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
                <Building2 size={13} />
                คลังของฉัน ({ownedList.length})
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <Tooltip
                  content="ต้องเข้าสู่ระบบเพื่อใช้โค้ดเชิญ"
                  disabled={canUseInvites}
                >
                  <button
                    type="button"
                    disabled={!canUseInvites}
                    onClick={() => setMode('join')}
                    className="ks-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <KeyRound size={13} />
                    เข้าร่วมด้วยโค้ดเชิญ
                  </button>
                </Tooltip>
                <button
                  type="button"
                  onClick={() => setMode('create')}
                  className="ks-btn-primary px-2.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Plus size={13} />
                  สร้างคลังใหม่
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {ownedList.map((inv) => renderInventoryCard(inv, false))}
            </div>
          </div>

          {/* Shared Inventories */}
          {sharedList.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-(--border-hairline)">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-(--text-muted)">
                <Share2 size={13} />
                คลังที่ได้รับเชิญ ({sharedList.length})
              </div>
              <div className="space-y-2">
                {sharedList.map((inv) => renderInventoryCard(inv, true))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
