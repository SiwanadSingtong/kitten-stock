'use client';

import {
  Check,
  Copy,
  History,
  KeyRound,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { DeleteDialog, type DeleteDialogPayload } from '@/components/ui/DeleteDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { Modal } from '@/components/ui/Modal';
import { Tooltip } from '@/components/ui/Tooltip';
import { useInventory } from '@/context/InventoryContext';
import { formatThaiDate } from '@/lib/format';
import { buildInviteLink, formatRemainingTime } from '@/lib/inviteCode';
import { ROLE_META } from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';
import { type FieldErrors, updateInviteCodeSchema, validateWithSchema } from '@/schemas';
import type {
  InventoryInviteCode,
  InviteCodeRedemption,
  InviteCodeStatus,
  InviteExpiry,
  InviteExpiryUnit,
} from '@/types/inventory';

const STATUS_META: Record<InviteCodeStatus, { label: string; badgeClass: string }> = {
  active: { label: 'ใช้งานได้', badgeClass: 'ks-badge-positive' },
  expired: { label: 'หมดอายุ', badgeClass: 'ks-badge-warning' },
  exhausted: { label: 'ใช้ครบแล้ว', badgeClass: 'ks-badge-neutral' },
  revoked: { label: 'ยกเลิกแล้ว', badgeClass: 'ks-badge-danger' },
};

interface InviteCodesSectionProps {
  onOpenCreateCode: () => void;
}

export const InviteCodesSection: React.FC<InviteCodesSectionProps> = ({ onOpenCreateCode }) => {
  const {
    canUseInvites,
    activeInviteCodes,
    updateInviteCode,
    revokeInviteCode,
    listInviteCodeRedemptions,
    showToast,
  } = useInventory();

  const [filter, setFilter] = useState<'active' | 'all'>('active');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Edit modal
  const [editingCode, setEditingCode] = useState<InventoryInviteCode | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editExpiryMode, setEditExpiryMode] = useState<'keep' | 'custom' | 'never'>('keep');
  const [editExpVal, setEditExpVal] = useState('7');
  const [editExpUnit, setEditExpUnit] = useState<InviteExpiryUnit>('days');
  const [editUnlimitedUses, setEditUnlimitedUses] = useState(false);
  const [editMaxUses, setEditMaxUses] = useState('1');
  const [editRequireApproval, setEditRequireApproval] = useState(false);
  const [editErrors, setEditErrors] = useState<FieldErrors>({});
  const editAction = useActionLoading();

  // Redemptions history modal
  const [historyCode, setHistoryCode] = useState<InventoryInviteCode | null>(null);
  const [historyRows, setHistoryRows] = useState<InviteCodeRedemption[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Revoke confirm dialog
  const [revokeTarget, setRevokeTarget] = useState<DeleteDialogPayload | null>(null);
  const revokeAction = useActionLoading();

  // Live countdown tick when there is at least one active code with <1 hour remaining
  const hasNearExpiry = activeInviteCodes.some((c) => {
    if (c.status !== 'active' || !c.expiresAt) return false;
    const diff = new Date(c.expiresAt).getTime() - nowMs;
    return diff > 0 && diff < 3_600_000;
  });

  useEffect(() => {
    if (!hasNearExpiry) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [hasNearExpiry]);

  if (!canUseInvites) return null;

  const visibleCodes =
    filter === 'active'
      ? activeInviteCodes.filter((c) => c.status === 'active')
      : activeInviteCodes;

  const handleCopy = async (text: string, id: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast(msg);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      showToast('ไม่สามารถคัดลอกได้', 'error');
    }
  };

  const openEditModal = (code: InventoryInviteCode) => {
    setEditingCode(code);
    setEditLabel(code.label || '');
    setEditExpiryMode('keep');
    setEditExpVal('7');
    setEditExpUnit('days');
    setEditUnlimitedUses(code.maxUses === undefined);
    setEditMaxUses(String(code.maxUses ?? Math.max(1, code.useCount || 5)));
    setEditRequireApproval(code.requireApproval);
    setEditErrors({});
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCode) return;

    const expiryPatch: InviteExpiry | null | undefined =
      editExpiryMode === 'keep'
        ? undefined
        : editExpiryMode === 'never'
        ? null
        : {
            value: editExpVal.trim() === '' ? 0 : Number(editExpVal),
            unit: editExpUnit,
          };

    const maxUsesPatch = editUnlimitedUses
      ? null
      : editMaxUses.trim() === ''
      ? 0
      : Number(editMaxUses);

    const parsed = validateWithSchema(updateInviteCodeSchema, {
      label: editLabel,
      expiry: expiryPatch,
      maxUses: maxUsesPatch,
      requireApproval: editRequireApproval,
    });
    if (!parsed.ok) {
      setEditErrors(parsed.fieldErrors);
      return;
    }
    if (
      typeof parsed.data.maxUses === 'number' &&
      parsed.data.maxUses < editingCode.useCount
    ) {
      setEditErrors({
        maxUses: `จำนวนครั้งต้องไม่น้อยกว่าจำนวนที่ใช้ไปแล้ว (${editingCode.useCount})`,
      });
      return;
    }

    setEditErrors({});
    await editAction.run(async () => {
      const res = await updateInviteCode(editingCode.id, parsed.data);
      if (res.ok) {
        setEditingCode(null);
      } else {
        setEditErrors({ _form: res.error || 'อัปเดตไม่สำเร็จ' });
      }
    });
  };

  const openHistoryModal = async (code: InventoryInviteCode) => {
    setHistoryCode(code);
    setHistoryRows([]);
    setHistoryLoading(true);
    try {
      const res = await listInviteCodeRedemptions(code.id);
      if (res.ok && res.redemptions) {
        setHistoryRows(res.redemptions);
      }
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <div className="space-y-3 pt-4 border-t border-(--border-hairline)">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound size={14} className="text-(--text-muted)" />
          <h3 className="text-xs font-semibold">
            โค้ดเชิญเข้าร่วมคลัง ({activeInviteCodes.length})
          </h3>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'active', label: 'ใช้งานได้' },
              { id: 'all', label: 'ทั้งหมด' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                filter === f.id
                  ? 'bg-(--text-primary) text-(--text-inverse)'
                  : 'bg-(--bg-subtle) text-(--text-secondary) hover:bg-(--bg-hover)'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {activeInviteCodes.length === 0 ? (
        <EmptyState
          variant="empty"
          compact
          bordered={false}
          title="ยังไม่มีโค้ดเชิญ"
          description="สร้างโค้ด KTN-XXXX-XXXX เพื่อให้ทีมงานกรอกเข้าร่วมคลังได้สะดวก"
          action={
            <button
              type="button"
              onClick={onOpenCreateCode}
              className="ks-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <Plus size={13} />
              สร้างโค้ดเชิญ
            </button>
          }
        />
      ) : visibleCodes.length === 0 ? (
        <EmptyState
          variant="no-results"
          compact
          bordered={false}
          title="ไม่พบโค้ดที่ใช้งานได้ตามเงื่อนไข"
          description="โค้ดทั้งหมดอาจหมดอายุ ใช้ครบจำนวน หรือถูกยกเลิกแล้ว"
          action={
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="ks-btn-secondary px-3 py-1.5 text-xs"
            >
              แสดงทั้งหมด
            </button>
          }
        />
      ) : (
        <div className="space-y-2">
          {visibleCodes.map((c) => {
            const st = STATUS_META[c.status];
            const roleMeta = ROLE_META[c.role];
            return (
              <div
                key={c.id}
                className="rounded-lg border border-(--border-hairline) bg-(--bg-subtle)/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handleCopy(c.code, `code-${c.id}`, 'คัดลอกโค้ดเชิญแล้ว')}
                      className="font-mono-num text-xs font-bold tracking-wider px-2 py-0.5 rounded bg-(--bg-surface) border border-(--border-hairline) hover:border-(--border-strong) inline-flex items-center gap-1.5"
                    >
                      {c.code}
                      {copiedId === `code-${c.id}` ? (
                        <Check size={11} className="text-(--pastel-sage-text)" />
                      ) : (
                        <Copy size={11} className="text-(--text-muted)" />
                      )}
                    </button>
                    <span className={`ks-badge ${st.badgeClass}`}>{st.label}</span>
                    <span className={`ks-badge ${roleMeta.badgeClass}`}>{roleMeta.label}</span>
                    {c.requireApproval && (
                      <span className="ks-badge ks-badge-warning">รออนุมัติ</span>
                    )}
                  </div>

                  <div className="text-[11px] text-(--text-muted) flex items-center gap-2 flex-wrap">
                    {c.label && (
                      <span className="font-medium text-(--text-secondary)">{c.label} ·</span>
                    )}
                    <span className="font-mono-num">
                      ใช้แล้ว {c.useCount}/{c.maxUses ?? '∞'} ครั้ง
                    </span>
                    <span>·</span>
                    <span>{formatRemainingTime(c.expiresAt, nowMs)}</span>
                    <span>·</span>
                    <span>โดย @{c.createdByUsername}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Tooltip content="คัดลอกลิงก์เชิญ">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          buildInviteLink(c.code),
                          `link-${c.id}`,
                          'คัดลอกลิงก์เชิญแล้ว'
                        )
                      }
                      className="ks-btn-ghost p-1.5"
                      aria-label="คัดลอกลิงก์เชิญ"
                    >
                      {copiedId === `link-${c.id}` ? (
                        <Check size={14} className="text-(--pastel-sage-text)" />
                      ) : (
                        <Link2 size={14} />
                      )}
                    </button>
                  </Tooltip>

                  <Tooltip content="ดูประวัติคนที่ใช้โค้ด">
                    <button
                      type="button"
                      onClick={() => void openHistoryModal(c)}
                      className="ks-btn-ghost p-1.5"
                      aria-label="ดูประวัติคนที่ใช้โค้ด"
                    >
                      <History size={14} />
                    </button>
                  </Tooltip>

                  {c.status !== 'revoked' && (
                    <>
                      <Tooltip content="แก้ไขอายุและจำนวนครั้ง">
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          className="ks-btn-ghost p-1.5"
                          aria-label="แก้ไขโค้ดเชิญ"
                        >
                          <Pencil size={14} />
                        </button>
                      </Tooltip>
                      <Tooltip content="ยกเลิกโค้ดเชิญ">
                        <button
                          type="button"
                          onClick={() =>
                            setRevokeTarget({
                              id: c.id,
                              name: c.code,
                              entityLabel: 'โค้ดเชิญ',
                              title: 'ยืนยันการยกเลิกโค้ดเชิญ',
                              description: `โค้ด ${c.code} จะไม่สามารถใช้เข้าร่วมคลังได้อีกต่อไป (สมาชิกที่เข้าร่วมไปแล้วจะยังอยู่เหมือนเดิม)`,
                              confirmLabel: 'ยกเลิกโค้ด',
                            })
                          }
                          className="ks-btn-ghost p-1.5 hover:text-(--pastel-rose-text)"
                          aria-label="ยกเลิกโค้ดเชิญ"
                        >
                          <Trash2 size={14} />
                        </button>
                      </Tooltip>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Invite Code Modal */}
      <Modal
        open={Boolean(editingCode)}
        onClose={() => setEditingCode(null)}
        title={`แก้ไขโค้ด ${editingCode?.code || ''}`}
        subtitle="ปรับชื่อเรียก อายุ และจำนวนครั้งที่ใช้ได้ (สิทธิ์ที่ผูกไว้จะคงเดิม)"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-(--text-secondary) mb-1">
              ชื่อเรียกโค้ด
            </label>
            <input
              type="text"
              maxLength={60}
              value={editLabel}
              onChange={(e) => setEditLabel(e.target.value)}
              placeholder="ไม่บังคับ"
              className="ks-input"
            />
            <FieldError message={editErrors.label} />
          </div>

          <div className="space-y-2">
            <FormLabel>ต่ออายุ / เปลี่ยนเวลาหมดอายุ</FormLabel>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'keep', label: 'คงเวลาเดิม' },
                  { id: 'custom', label: 'ตั้งเวลาใหม่นับจากตอนนี้' },
                  { id: 'never', label: 'ไม่หมดอายุ' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setEditExpiryMode(m.id)}
                  className={`px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                    editExpiryMode === m.id
                      ? 'border-(--text-primary) bg-(--text-primary) text-(--text-inverse)'
                      : 'border-(--border-hairline) bg-(--bg-subtle) text-(--text-secondary)'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {editExpiryMode === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  value={editExpVal}
                  onChange={(e) => setEditExpVal(e.target.value)}
                  className="ks-input font-mono-num"
                />
                <select
                  value={editExpUnit}
                  onChange={(e) => setEditExpUnit(e.target.value as InviteExpiryUnit)}
                  className="ks-input"
                >
                  <option value="minutes">นาที</option>
                  <option value="hours">ชั่วโมง</option>
                  <option value="days">วัน</option>
                </select>
              </div>
            )}
            <FieldError message={editErrors.expiry} />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <FormLabel>จำนวนครั้งที่ใช้ได้ทั้งหมด</FormLabel>
              <label className="inline-flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={editUnlimitedUses}
                  onChange={(e) => setEditUnlimitedUses(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-(--text-primary)"
                />
                ไม่จำกัด
              </label>
            </div>
            {!editUnlimitedUses && (
              <input
                type="number"
                min={Math.max(1, editingCode?.useCount || 1)}
                max={500}
                value={editMaxUses}
                onChange={(e) => setEditMaxUses(e.target.value)}
                className="ks-input font-mono-num"
              />
            )}
            <FieldError message={editErrors.maxUses} />
          </div>

          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={editRequireApproval}
              onChange={(e) => setEditRequireApproval(e.target.checked)}
              className="h-4 w-4 rounded accent-(--text-primary)"
            />
            ต้องอนุมัติก่อนเข้าร่วมคลัง
          </label>

          <FieldError message={editErrors._form} />

          <div className="flex justify-end gap-2 pt-2 border-t border-(--border-hairline)">
            <button
              type="button"
              disabled={editAction.loading}
              onClick={() => setEditingCode(null)}
              className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={editAction.loading}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {editAction.loading && <Loader2 size={13} className="animate-spin" />}
              บันทึกการเปลี่ยนแปลง
            </button>
          </div>
        </form>
      </Modal>

      {/* Redemption History Modal */}
      <Modal
        open={Boolean(historyCode)}
        onClose={() => setHistoryCode(null)}
        title={`ประวัติการใช้โค้ด ${historyCode?.code || ''}`}
        subtitle={historyCode?.label || 'รายชื่อผู้ใช้ที่กรอกโค้ดเชิญนี้'}
      >
        {historyLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-(--text-muted)">
            <Loader2 size={14} className="animate-spin" />
            กำลังโหลดประวัติการใช้โค้ด...
          </div>
        ) : historyRows.length === 0 ? (
          <EmptyState
            variant="empty"
            compact
            bordered={false}
            title="ยังไม่มีผู้ใช้งานโค้ดนี้"
            description="เมื่อมีผู้ใช้กรอกโค้ดเข้าร่วมคลัง รายชื่อจะแสดงที่นี่"
          />
        ) : (
          <div className="divide-y divide-(--border-hairline)">
            {historyRows.map((row) => (
              <div key={row.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono-num font-semibold">@{row.username}</span>
                  <div className="text-[11px] text-(--text-muted) font-mono-num">
                    {formatThaiDate(row.createdAt.slice(0, 10))}
                  </div>
                </div>
                <span
                  className={`ks-badge ${
                    row.result === 'joined' ? 'ks-badge-positive' : 'ks-badge-warning'
                  }`}
                >
                  {row.result === 'joined' ? 'เข้าร่วมทันที' : 'ส่งคำขอรออนุมัติ'}
                </span>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <DeleteDialog
        open={Boolean(revokeTarget)}
        payload={revokeTarget}
        loading={revokeAction.loading}
        onClose={() => setRevokeTarget(null)}
        onConfirm={async (payload) => {
          await revokeAction.run(() => revokeInviteCode(payload.id));
          setRevokeTarget(null);
        }}
      />
    </div>
  );
};
