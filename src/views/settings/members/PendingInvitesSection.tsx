'use client';

import { Check, Clock, Loader2, UserCheck, X } from 'lucide-react';
import React, { useState } from 'react';
import { DeleteDialog, type DeleteDialogPayload } from '@/components/ui/DeleteDialog';
import { useInventory } from '@/context/InventoryContext';
import { formatRemainingTime } from '@/lib/inviteCode';
import { countEnabledPermissions, PERMISSION_CATALOG, ROLE_META } from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';

export const PendingInvitesSection: React.FC = () => {
  const { activeInvitations, revokeInvitation, reviewJoinRequest } = useInventory();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<DeleteDialogPayload | null>(null);
  const revokeAction = useActionLoading();

  const joinRequests = activeInvitations.filter((i) => i.kind === 'code_request');
  const directInvites = activeInvitations.filter((i) => i.kind === 'direct');

  if (joinRequests.length === 0 && directInvites.length === 0) {
    return null;
  }

  const handleReview = async (id: string, approve: boolean) => {
    setBusyId(id);
    try {
      await reviewJoinRequest(id, approve);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 pt-3 border-t border-(--border-hairline)">
      {/* Pending Join Requests from Invite Codes */}
      {joinRequests.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <UserCheck size={14} className="text-(--pastel-ochre-text)" />
            <h3 className="text-xs font-semibold">คำขอเข้าร่วมรออนุมัติ</h3>
            <span className="ks-badge ks-badge-warning font-mono-num">
              {joinRequests.length}
            </span>
          </div>

          <div className="space-y-2">
            {joinRequests.map((req) => {
              const roleMeta = ROLE_META[req.role];
              const permCount = countEnabledPermissions(req.permissions);
              const isBusy = busyId === req.id;

              return (
                <div
                  key={req.id}
                  className="rounded-lg border border-(--pastel-ochre-bg) bg-(--bg-subtle) p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-num text-xs font-semibold text-(--text-primary)">
                        @{req.inviteeUsername}
                      </span>
                      <span className={`ks-badge ${roleMeta.badgeClass}`}>{roleMeta.label}</span>
                    </div>
                    <div className="text-[11px] text-(--text-muted)">
                      ขอเข้าคลังผ่านโค้ด · สิทธิ์ {permCount}/{PERMISSION_CATALOG.length} ·{' '}
                      โค้ดสร้างโดย @{req.invitedByUsername}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleReview(req.id, true)}
                      className="ks-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1 disabled:opacity-60"
                    >
                      {isBusy ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                      อนุมัติ
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleReview(req.id, false)}
                      className="ks-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1 hover:text-(--pastel-rose-text) disabled:opacity-60"
                    >
                      <X size={12} />
                      ปฏิเสธ
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pending Direct Invitations */}
      {directInvites.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Clock size={14} className="text-(--text-muted)" />
            <h3 className="text-xs font-semibold">คำเชิญที่รอตอบรับ ({directInvites.length})</h3>
          </div>

          <div className="divide-y divide-(--border-hairline) rounded-lg border border-(--border-hairline) bg-(--bg-subtle)/50 px-3">
            {directInvites.map((inv) => {
              const roleMeta = ROLE_META[inv.role];
              return (
                <div
                  key={inv.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-num text-xs font-semibold">
                        @{inv.inviteeUsername}
                      </span>
                      <span className={`ks-badge ${roleMeta.badgeClass}`}>{roleMeta.label}</span>
                      <span className="text-[11px] text-(--text-muted)">
                        · {formatRemainingTime(inv.expiresAt)}
                      </span>
                    </div>
                    <div className="text-[11px] text-(--text-muted) truncate">
                      เชิญโดย @{inv.invitedByUsername}
                      {inv.message ? ` · "${inv.message}"` : ''}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setRevokeTarget({
                        id: inv.id,
                        name: `@${inv.inviteeUsername}`,
                        entityLabel: 'คำเชิญ',
                        title: 'ยืนยันการยกเลิกคำเชิญ',
                        description: `คุณต้องการยกเลิกคำเชิญของ @${inv.inviteeUsername} ใช่หรือไม่?`,
                        confirmLabel: 'ยกเลิกคำเชิญ',
                      })
                    }
                    className="ks-btn-ghost px-2.5 py-1 text-xs text-(--pastel-rose-text) self-start sm:self-center shrink-0"
                  >
                    ยกเลิกคำเชิญ
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <DeleteDialog
        open={Boolean(revokeTarget)}
        payload={revokeTarget}
        loading={revokeAction.loading}
        onClose={() => setRevokeTarget(null)}
        onConfirm={async (payload) => {
          await revokeAction.run(() => revokeInvitation(payload.id));
          setRevokeTarget(null);
        }}
      />
    </div>
  );
};
