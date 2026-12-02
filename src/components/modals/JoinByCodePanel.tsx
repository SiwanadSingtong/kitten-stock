'use client';

import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  LogIn,
  ShieldCheck,
  Users,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { useInventory } from '@/context/InventoryContext';
import { formatInviteCodeInput, formatRemainingTime } from '@/lib/inviteCode';
import { PERMISSION_CATALOG, ROLE_META } from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';
import { redeemCodeSchema, validateWithSchema } from '@/schemas';
import type { InviteCodePreview } from '@/types/inventory';

interface JoinByCodePanelProps {
  initialCode?: string;
  onCancel?: () => void;
  onJoined?: (inventoryId: string) => void;
  autoPreviewOnMount?: boolean;
}

export const JoinByCodePanel: React.FC<JoinByCodePanelProps> = ({
  initialCode = '',
  onCancel,
  onJoined,
  autoPreviewOnMount = false,
}) => {
  const {
    canUseInvites,
    previewInviteCode,
    redeemInviteCode,
    selectInventory,
    signOut,
  } = useInventory();

  const [codeInput, setCodeInput] = useState(() => formatInviteCodeInput(initialCode));
  const [codeError, setCodeError] = useState('');
  const [preview, setPreview] = useState<InviteCodePreview | null>(null);
  const [pendingApprovalResult, setPendingApprovalResult] = useState<string | null>(null);

  const previewAction = useActionLoading();
  const redeemAction = useActionLoading();
  const autoCheckedRef = useRef(false);

  const runPreview = async (rawCode: string) => {
    const parsed = validateWithSchema(redeemCodeSchema, { code: rawCode });
    if (!parsed.ok) {
      setCodeError(parsed.firstError);
      return;
    }
    setCodeError('');
    await previewAction.run(async () => {
      const res = await previewInviteCode(parsed.data.code);
      if (!res.ok || !res.preview) {
        setCodeError(res.error || 'ไม่สามารถตรวจสอบโค้ดได้');
        return;
      }
      setPreview(res.preview);
    });
  };

  useEffect(() => {
    if (!autoPreviewOnMount || autoCheckedRef.current || !canUseInvites || !initialCode.trim()) {
      return;
    }
    autoCheckedRef.current = true;
    const parsed = validateWithSchema(redeemCodeSchema, { code: initialCode });
    if (!parsed.ok) return;
    let cancelled = false;
    void previewInviteCode(parsed.data.code).then((res) => {
      if (cancelled) return;
      if (res.ok && res.preview) {
        setPreview(res.preview);
      } else {
        setCodeError(res.error || 'ไม่สามารถตรวจสอบโค้ดได้');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [autoPreviewOnMount, canUseInvites, initialCode, previewInviteCode]);

  if (!canUseInvites) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-(--border-hairline) bg-(--bg-subtle) p-5 text-center space-y-2.5">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-(--bg-surface) border border-(--border-hairline) text-(--text-muted)">
            <KeyRound size={18} />
          </div>
          <div className="text-sm font-semibold">ต้องเข้าสู่ระบบเพื่อเข้าร่วมคลังด้วยโค้ดเชิญ</div>
          <p className="text-xs text-(--text-muted) max-w-sm mx-auto">
            โหมด Local Demo ทำงานเฉพาะในเครื่องของคุณ หากมีโค้ดเชิญ KTN-XXXX-XXXX กรุณาเข้าสู่ระบบบัญชีจริงก่อนใช้งาน
          </p>
          <div className="pt-2 flex items-center justify-center gap-2">
            {onCancel && (
              <button type="button" onClick={onCancel} className="ks-btn-secondary px-3.5 py-2 text-xs">
                ย้อนกลับ
              </button>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <LogIn size={13} />
              ไปหน้าเข้าสู่ระบบ
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (pendingApprovalResult) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-(--pastel-ochre-bg) bg-(--bg-subtle) p-5 text-center space-y-2.5">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-(--pastel-ochre-bg) text-(--pastel-ochre-text)">
            <Clock size={18} />
          </div>
          <div className="text-sm font-semibold">ส่งคำขอเข้าร่วมคลังแล้ว</div>
          <p className="text-xs text-(--text-secondary)">
            คำขอเข้าร่วมคลัง <span className="font-semibold">{pendingApprovalResult}</span>{' '}
            ถูกส่งไปยังผู้จัดการคลังแล้ว กรุณารอการอนุมัติ
          </p>
        </div>

        <div className="flex justify-end gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="ks-btn-primary px-4 py-2 text-xs">
              ตกลง
            </button>
          )}
        </div>
      </div>
    );
  }

  if (preview) {
    const roleMeta = ROLE_META[preview.role];
    const grantedPerms = PERMISSION_CATALOG.filter((p) => preview.permissions[p.key]);

    const handleRedeem = async () => {
      await redeemAction.run(async () => {
        const res = await redeemInviteCode(codeInput);
        if (!res.ok) {
          if (res.errorCode === 'ALREADY_MEMBER' && res.inventoryId) {
            setPreview({ ...preview, alreadyMember: true });
            return;
          }
          setCodeError(res.error || 'เข้าร่วมคลังไม่สำเร็จ');
          setPreview(null);
          return;
        }
        if (res.result === 'pending_approval') {
          setPendingApprovalResult(res.inventoryName || preview.inventoryName);
        } else if (res.inventoryId) {
          onJoined?.(res.inventoryId);
        }
      });
    };

    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-(--border-strong) bg-(--bg-subtle) p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <Building2 size={15} className="text-(--text-secondary)" />
                <span className="text-sm font-semibold">{preview.inventoryName}</span>
                <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-(--bg-active)">
                  {preview.inventoryCode}
                </span>
              </div>
              <div className="mt-1 text-xs text-(--text-muted) flex items-center gap-2 flex-wrap">
                <span>เจ้าของ: @{preview.ownerUsername}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-mono-num">
                  <Users size={12} />
                  สมาชิก {preview.memberCount} คน
                </span>
                <span>·</span>
                <span>{formatRemainingTime(preview.expiresAt)}</span>
              </div>
            </div>
            <span className={`ks-badge ${roleMeta.badgeClass} shrink-0`}>{roleMeta.label}</span>
          </div>

          <div className="pt-2.5 border-t border-(--border-hairline) space-y-1.5">
            <div className="text-[11px] font-semibold text-(--text-secondary) flex items-center gap-1.5">
              <ShieldCheck size={13} />
              สิทธิ์ที่คุณจะได้รับ ({grantedPerms.length}/{PERMISSION_CATALOG.length} ข้อ)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {grantedPerms.length === 0 ? (
                <span className="text-[11px] text-(--text-muted)">ดูข้อมูลอย่างเดียว</span>
              ) : (
                grantedPerms.map((p) => (
                  <span key={p.key} className="ks-badge ks-badge-neutral">
                    {p.label}
                  </span>
                ))
              )}
            </div>
          </div>

          {preview.requireApproval && !preview.alreadyMember && (
            <div className="rounded-lg border border-(--pastel-ochre-bg) bg-(--pastel-ochre-bg)/35 px-3 py-2 text-[11.5px] text-(--pastel-ochre-text) flex items-center gap-2">
              <Clock size={14} className="shrink-0" />
              <span>โค้ดนี้ต้องรอผู้จัดการคลังอนุมัติก่อนจึงจะเข้าใช้งานคลังได้</span>
            </div>
          )}

          {preview.alreadyMember && (
            <div className="rounded-lg border border-(--pastel-sage-bg) bg-(--pastel-sage-bg)/35 px-3 py-2 text-[11.5px] text-(--pastel-sage-text) flex items-center gap-2">
              <CheckCircle2 size={14} className="shrink-0" />
              <span>คุณเป็นสมาชิกของคลังนี้อยู่แล้ว</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-(--border-hairline)">
          <button
            type="button"
            disabled={redeemAction.loading}
            onClick={() => {
              setPreview(null);
              setCodeError('');
            }}
            className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
          >
            เปลี่ยนโค้ด
          </button>

          {preview.alreadyMember ? (
            <button
              type="button"
              onClick={() => {
                selectInventory(preview.inventoryId);
                onJoined?.(preview.inventoryId);
              }}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              สลับไปยังคลังนี้
              <ArrowRight size={13} />
            </button>
          ) : (
            <button
              type="button"
              disabled={redeemAction.loading}
              onClick={() => void handleRedeem()}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {redeemAction.loading && <Loader2 size={13} className="animate-spin" />}
              {redeemAction.loading
                ? 'กำลังดำเนินการ...'
                : preview.requireApproval
                ? 'ส่งคำขอเข้าร่วมคลัง'
                : 'เข้าร่วมคลังทันที'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void runPreview(codeInput);
      }}
      className="space-y-4"
    >
      <div>
        <FormLabel required>กรอกโค้ดเชิญเข้าร่วมคลัง</FormLabel>
        <input
          type="text"
          value={codeInput}
          onChange={(e) => {
            setCodeInput(formatInviteCodeInput(e.target.value));
            if (codeError) setCodeError('');
          }}
          placeholder="KTN-7QX4-M2PA"
          autoFocus
          className="ks-input font-mono-num text-base tracking-[0.12em] uppercase text-center py-2.5"
        />
        <FieldError message={codeError} />
        <p className="mt-1.5 text-[11px] text-(--text-muted)">
          ระบบจะแสดงชื่อคลังและสิทธิ์ที่จะได้รับให้ตรวจสอบก่อนกดเข้าร่วม
        </p>
      </div>

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-(--border-hairline)">
        {onCancel && (
          <button
            type="button"
            disabled={previewAction.loading}
            onClick={onCancel}
            className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
          >
            ย้อนกลับ
          </button>
        )}
        <button
          type="submit"
          disabled={previewAction.loading}
          className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          {previewAction.loading ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <KeyRound size={13} />
          )}
          {previewAction.loading ? 'กำลังตรวจสอบโค้ด...' : 'ตรวจสอบโค้ด'}
        </button>
      </div>
    </form>
  );
};
