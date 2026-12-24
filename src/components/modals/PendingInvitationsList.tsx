'use client';

import { Check, Loader2, MailCheck, X } from 'lucide-react';
import React, { useState } from 'react';
import { DeleteDialog, type DeleteDialogPayload } from '@/components/ui/DeleteDialog';
import { useInventory } from '@/context/InventoryContext';
import { formatRemainingTime } from '@/lib/inviteCode';
import { countEnabledPermissions, PERMISSION_CATALOG, ROLE_META } from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';

export const PendingInvitationsList: React.FC = () => {
  const { myPendingInvitations, respondInvitation } = useInventory();
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [declineTarget, setDeclineTarget] = useState<DeleteDialogPayload | null>(null);
  const declineAction = useActionLoading();

  if (myPendingInvitations.length === 0) {
    return null;
  }

  const handleAccept = async (id: string) => {
    setAcceptingId(id);
    try {
      await respondInvitation(id, true);
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <div className="space-y-2.5 pb-4 border-b border-(--border-hairline)">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-(--pastel-sage-text)">
        <span aria-hidden="true" className="relative flex h-2 w-2 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-(--bar-rose) opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-(--bar-rose)" />
        </span>
        <MailCheck size={13} />
        คำเชิญที่รอคุณตอบรับ ({myPendingInvitations.length})
      </div>

      <div className="space-y-2">
        {myPendingInvitations.map((inv) => {
          const roleMeta = ROLE_META[inv.role];
          const permCount = countEnabledPermissions(inv.permissions);
          const isAccepting = acceptingId === inv.id;

          return (
            <div
              key={inv.id}
              className="rounded-[10px] border border-(--pastel-sage-bg) bg-(--bg-subtle) p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-(--text-primary)">
                      {inv.inventoryName || 'คลังสินค้า'}
                    </span>
                    {inv.inventoryCode && (
                      <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-(--bg-active) text-(--text-secondary)">
                        {inv.inventoryCode}
                      </span>
                    )}
                    <span className={`ks-badge ${roleMeta.badgeClass}`}>{roleMeta.label}</span>
                  </div>
                  <div className="mt-1 text-[11.5px] text-(--text-muted)">
                    เชิญโดย <span className="font-mono-num">@{inv.invitedByUsername}</span> · สิทธิ์{' '}
                    {permCount}/{PERMISSION_CATALOG.length} · {formatRemainingTime(inv.expiresAt)}
                  </div>
                  {inv.message && (
                    <p className="mt-1.5 text-xs text-(--text-secondary) rounded-md bg-(--bg-surface) border border-(--border-hairline) px-2.5 py-1.5">
                      &ldquo;{inv.message}&rdquo;
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isAccepting}
                  onClick={() =>
                    setDeclineTarget({
                      id: inv.id,
                      name: inv.inventoryName || 'คลังสินค้านี้',
                      entityLabel: 'คำเชิญ',
                      title: 'ยืนยันการปฏิเสธคำเชิญ',
                      description: `คุณต้องการปฏิเสธคำเชิญเข้าร่วมคลัง "${inv.inventoryName || '-'}" ใช่หรือไม่?`,
                      confirmLabel: 'ปฏิเสธคำเชิญ',
                    })
                  }
                  className="ks-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1 hover:text-(--pastel-rose-text) disabled:opacity-50"
                >
                  <X size={13} />
                  ปฏิเสธ
                </button>
                <button
                  type="button"
                  disabled={isAccepting}
                  onClick={() => void handleAccept(inv.id)}
                  className="ks-btn-primary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isAccepting ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Check size={13} />
                  )}
                  {isAccepting ? 'กำลังเข้าร่วม...' : 'ยอมรับและเข้าคลัง'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <DeleteDialog
        open={Boolean(declineTarget)}
        payload={declineTarget}
        loading={declineAction.loading}
        onClose={() => setDeclineTarget(null)}
        onConfirm={async (payload) => {
          await declineAction.run(() => respondInvitation(payload.id, false));
          setDeclineTarget(null);
        }}
      />
    </div>
  );
};
