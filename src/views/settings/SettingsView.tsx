'use client';

import {
  Building2,
  Download,
  Loader2,
  LogIn,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { DeleteDialog, type DeleteDialogPayload } from '@/components/ui/DeleteDialog';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { Modal } from '@/components/ui/Modal';
import { Tooltip } from '@/components/ui/Tooltip';
import { useInventory } from '@/context/InventoryContext';
import { getTodayDateString } from '@/lib/format';
import {
  canPerformAction,
  clampPermissionsToMember,
  countEnabledPermissions,
  getDefaultPermissionsForRole,
  PERMISSION_CATALOG,
  ROLE_META,
} from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';
import type { FieldErrors } from '@/schemas';
import type {
  InvitableRole,
  InventoryMember,
  PermissionMap,
} from '@/types/inventory';
import { InviteCodesSection } from './members/InviteCodesSection';
import { InviteMemberModal } from './members/InviteMemberModal';
import { PendingInvitesSection } from './members/PendingInvitesSection';
import { RolePermissionsPicker } from './members/RolePermissionsPicker';

export const SettingsView: React.FC = () => {
  const {
    inventories,
    activeInventory,
    activeMembers,
    currentMembership,
    canUseInvites,
    signOut,
    setInventorySwitcherOpen,
    updateActiveInventory,
    deleteInventory,
    updateMemberPermissions,
    removeMember,
    exportBackupJson,
    importBackupJson,
    resetDemoData,
    showToast,
  } = useInventory();

  // Active Inventory Settings State
  const [invName, setInvName] = useState(activeInventory?.name || '');
  const [invCode, setInvCode] = useState(activeInventory?.code || '');
  const [invDesc, setInvDesc] = useState(activeInventory?.description || '');
  const [deleteTarget, setDeleteTarget] = useState<
    DeleteDialogPayload<{ kind: 'member' | 'inventory' | 'reset_demo' }> | null
  >(null);
  const settingsSaveAction = useActionLoading();
  const memberSaveAction = useActionLoading();
  const deleteAction = useActionLoading();
  const [defaultMinStock, setDefaultMinStock] = useState(
    String(activeInventory?.defaultMinStock ?? 5)
  );
  const [allowNegative, setAllowNegative] = useState(Boolean(activeInventory?.allowNegativeStock));

  useEffect(() => {
    if (!activeInventory) return;
    setInvName(activeInventory.name);
    setInvCode(activeInventory.code);
    setInvDesc(activeInventory.description || '');
    setDefaultMinStock(String(activeInventory.defaultMinStock));
    setAllowNegative(Boolean(activeInventory.allowNegativeStock));
  }, [activeInventory]);

  // Invite Modal State (2 Tabs: @username + Invite Code)
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteModalTab, setInviteModalTab] = useState<'username' | 'code'>('username');
  const [inviteModalKey, setInviteModalKey] = useState(0);

  // Edit Member Permission Modal State
  const [editingMember, setEditingMember] = useState<InventoryMember | null>(null);
  const [memberRole, setMemberRole] = useState<InvitableRole>('staff');
  const [memberPerms, setMemberPerms] = useState<PermissionMap>(() =>
    getDefaultPermissionsForRole('staff')
  );

  const canManageMembers = canPerformAction(currentMembership, 'manage_members');
  const canManageSettings = canPerformAction(currentMembership, 'manage_settings');
  const isOwner = currentMembership?.role === 'owner';
  const isLastInventory = inventories.length <= 1;

  const openInviteModal = (tab: 'username' | 'code' = 'username') => {
    if (!canUseInvites) return;
    setInviteModalTab(tab);
    setInviteModalKey((k) => k + 1);
    setInviteModalOpen(true);
  };

  const openEditPermissionsModal = (member: InventoryMember) => {
    if (member.role === 'owner') return;
    setEditingMember(member);
    setMemberRole(member.role);
    setMemberPerms(clampPermissionsToMember(member.permissions, currentMembership));
  };

  const handleSubmitEditPermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    await memberSaveAction.run(async () => {
      const res = await updateMemberPermissions(editingMember.id, {
        role: memberRole,
        permissions: clampPermissionsToMember(memberPerms, currentMembership),
      });
      if (res.ok) {
        setEditingMember(null);
      }
    });
  };

  const [settingsErrors, setSettingsErrors] = useState<FieldErrors>({});

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: FieldErrors = {};
    if (!invName.trim()) errs.invName = 'กรุณาระบุชื่อคลังสินค้า';
    if (!invCode.trim()) errs.invCode = 'กรุณาระบุรหัสคลัง';
    if (Object.keys(errs).length > 0) {
      setSettingsErrors(errs);
      return;
    }
    setSettingsErrors({});
    await settingsSaveAction.run(() => {
      updateActiveInventory({
        name: invName.trim(),
        code: invCode.trim().toUpperCase(),
        description: invDesc.trim() || undefined,
        defaultMinStock: Math.max(0, Number(defaultMinStock) || 0),
        allowNegativeStock: allowNegative,
      });
    });
  };

  const handleDownloadJson = () => {
    const blob = new Blob([exportBackupJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kitten-stock-backup-${getTodayDateString()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('ดาวน์โหลดไฟล์สำรองข้อมูล JSON แล้ว');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importBackupJson(String(reader.result || ''));
      if (!res.ok) showToast(res.error || 'นำเข้าไฟล์ไม่สำเร็จ', 'error');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 animate-ks-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">ตั้งค่าคลัง &amp; สิทธิ์สมาชิก</h1>
          <p className="text-xs text-(--text-secondary) mt-0.5">
            เชิญผู้ใช้อื่นเข้ามาดูหรือช่วยจัดการคลัง &quot;{activeInventory?.name}&quot; พร้อมกำหนดสิทธิ์รายข้อ
          </p>
        </div>
        <button
          type="button"
          onClick={() => setInventorySwitcherOpen(true)}
          className="ks-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
        >
          <Building2 size={14} />
          สลับคลัง / สร้างคลังใหม่
        </button>
      </div>

      {/* My Current Role & Active Permissions Summary */}
      {currentMembership && (
        <div className="ks-card p-5 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-(--pastel-sage-text)" />
              <h2 className="text-sm font-semibold">สิทธิ์การใช้งานของคุณในคลังนี้</h2>
            </div>
            <span className={`ks-badge ${ROLE_META[currentMembership.role].badgeClass}`}>
              {ROLE_META[currentMembership.role].label} (
              {countEnabledPermissions(currentMembership.permissions)}/{PERMISSION_CATALOG.length}{' '}
              สิทธิ์)
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PERMISSION_CATALOG.map((perm) => {
              const allowed =
                currentMembership.role === 'owner' || currentMembership.permissions[perm.key];
              return (
                <span
                  key={perm.key}
                  className={`ks-badge ${
                    allowed ? 'ks-badge-positive' : 'ks-badge-neutral opacity-50 line-through'
                  }`}
                >
                  {perm.label}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Team Members & Granular Role Permissions */}
      <section className="ks-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold inline-flex items-center gap-2">
              <Users size={15} />
              สมาชิกและบทบาทหน้าที่ในคลัง ({activeMembers.length} คน)
            </h2>
            <p className="text-xs text-(--text-muted) mt-0.5">
              เชิญผู้ใช้รายอื่นด้วย Username/อีเมล และกำหนดได้ละเอียดว่าแต่ละคนทำอะไรในคลังนี้ได้บ้าง
            </p>
          </div>

          <RoleGuard action="manage_members">
            <Tooltip
              content="ต้องเข้าสู่ระบบเพื่อเชิญสมาชิก"
              disabled={canUseInvites}
            >
              <button
                type="button"
                disabled={!canUseInvites}
                onClick={() => openInviteModal('username')}
                className="ks-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <UserPlus size={14} />
                เชิญสมาชิก
              </button>
            </Tooltip>
          </RoleGuard>
        </div>

        {!canUseInvites && canManageMembers && (
          <div className="rounded-lg border border-(--border-hairline) bg-(--bg-subtle) p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs">
              <div className="font-semibold text-(--text-primary)">
                ต้องเข้าสู่ระบบเพื่อใช้ระบบเชิญสมาชิกและโค้ดเชิญ
              </div>
              <div className="text-[11px] text-(--text-muted) mt-0.5">
                โหมด Local Demo ทำงานเฉพาะในเครื่องของคุณ หากต้องการเชิญทีมงานข้ามอุปกรณ์กรุณาเข้าสู่ระบบ
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="ks-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center"
            >
              <LogIn size={13} />
              ไปหน้าเข้าสู่ระบบ
            </button>
          </div>
        )}

        <div className="divide-y divide-(--border-hairline)">
          {activeMembers.map((member) => {
            const roleMeta = ROLE_META[member.role];
            const enabledCount =
              member.role === 'owner'
                ? PERMISSION_CATALOG.length
                : countEnabledPermissions(member.permissions);
            const canEditThisMember =
              canManageMembers &&
              member.role !== 'owner' &&
              (isOwner || member.role !== 'manager');

            return (
              <div
                key={member.id}
                className="py-3.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{member.displayName || member.username}</span>
                    <span className="font-mono-num text-xs text-(--text-muted)">
                      @{member.username}
                    </span>
                    <span className={`ks-badge ${roleMeta.badgeClass}`}>{roleMeta.label}</span>
                  </div>
                  <div className="text-[11.5px] text-(--text-muted)">
                    เปิดใช้งาน {enabledCount} จาก {PERMISSION_CATALOG.length} สิทธิ์ · เชิญโดย @
                    {member.invitedBy}
                  </div>
                </div>

                {canEditThisMember && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditPermissionsModal(member)}
                      className="ks-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      <SlidersHorizontal size={13} />
                      กำหนดสิทธิ์
                    </button>
                    <Tooltip content="ถอดถอนสมาชิก">
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            id: member.id,
                            name: `@${member.username}`,
                            entityLabel: 'สมาชิก',
                            title: 'ยืนยันการถอดถอนสมาชิก',
                            description: `คุณต้องการถอดถอน @${member.username} ออกจากคลังนี้ใช่หรือไม่?`,
                            confirmLabel: 'ถอดถอนสมาชิก',
                            data: { kind: 'member' },
                          })
                        }
                        className="ks-btn-ghost p-1.5 hover:text-(--pastel-rose-text)"
                        aria-label="ลบสมาชิก"
                      >
                        <Trash2 size={14} />
                      </button>
                    </Tooltip>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <RoleGuard action="manage_members">
          <PendingInvitesSection />
          <InviteCodesSection onOpenCreateCode={() => openInviteModal('code')} />
        </RoleGuard>
      </section>

      {/* Inventory Preferences */}
      <RoleGuard action="manage_settings">
        <form onSubmit={handleSaveSettings} className="ks-card p-5 space-y-4">
          <h2 className="text-sm font-semibold">ตั้งค่าคลังสินค้าปัจจุบัน</h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <FormLabel required>ชื่อคลังสินค้า</FormLabel>
              <input
                type="text"
                value={invName}
                onChange={(e) => {
                  setInvName(e.target.value);
                  if (settingsErrors.invName) setSettingsErrors((prev) => ({ ...prev, invName: '' }));
                }}
                disabled={!canManageSettings}
                className="ks-input"
              />
              <FieldError message={settingsErrors.invName} />
            </div>
            <div>
              <FormLabel required>รหัสคลัง</FormLabel>
              <input
                type="text"
                value={invCode}
                onChange={(e) => {
                  setInvCode(e.target.value.toUpperCase());
                  if (settingsErrors.invCode) setSettingsErrors((prev) => ({ ...prev, invCode: '' }));
                }}
                disabled={!canManageSettings}
                className="ks-input font-mono-num uppercase"
              />
              <FieldError message={settingsErrors.invCode} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-(--text-secondary) mb-1">
              คำอธิบายคลัง
            </label>
            <input
              type="text"
              value={invDesc}
              onChange={(e) => setInvDesc(e.target.value)}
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
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={allowNegative}
                  onChange={(e) => setAllowNegative(e.target.checked)}
                  className="h-4 w-4 rounded accent-(--text-primary)"
                />
                อนุญาตให้สต็อกติดลบได้เมื่อเบิกออกเกินยอดคงเหลือ
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-(--border-hairline)">
            {isOwner && activeInventory ? (
              <Tooltip
                content="ไม่สามารถลบได้ เนื่องจากระบบต้องมีคลังสินค้าหลักอย่างน้อย 1 คลัง"
                disabled={!isLastInventory}
                className={isLastInventory ? 'cursor-not-allowed' : undefined}
              >
                <button
                  type="button"
                  disabled={isLastInventory}
                  onClick={() =>
                    setDeleteTarget({
                      id: activeInventory.id,
                      name: activeInventory.name,
                      entityLabel: 'คลังสินค้า',
                      warning: 'ข้อมูลสินค้า ประวัติความเคลื่อนไหว และสมาชิกทั้งหมดในคลังนี้จะถูกลบอย่างถาวร',
                      data: { kind: 'inventory' },
                    })
                  }
                  className="ks-btn-ghost px-3 py-2 text-xs text-(--pastel-rose-text) disabled:opacity-40 disabled:pointer-events-none"
                >
                  ลบคลังสินค้านี้
                </button>
              </Tooltip>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={settingsSaveAction.loading}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {settingsSaveAction.loading && <Loader2 size={13} className="animate-spin" />}
              {settingsSaveAction.loading ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าคลัง'}
            </button>
          </div>
        </form>
      </RoleGuard>

      {/* Backup & Demo Reset */}
      <section className="ks-card p-5 space-y-3">
        <h2 className="text-sm font-semibold">สำรองและกู้คืนข้อมูล (Backup &amp; Restore)</h2>
        <div className="flex items-center gap-2 flex-wrap">
          <RoleGuard action="export_data">
            <button
              type="button"
              onClick={handleDownloadJson}
              className="ks-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Download size={14} />
              ส่งออก JSON ทั้งระบบ
            </button>
          </RoleGuard>
          <RoleGuard action="manage_settings">
            <label className="ks-btn-secondary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <Upload size={14} />
              นำเข้าไฟล์ JSON
              <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
            </label>
          </RoleGuard>
          <button
            type="button"
            onClick={() =>
              setDeleteTarget({
                id: 'reset_demo',
                name: 'ข้อมูลตัวอย่างเริ่มต้น',
                title: 'ยืนยันการรีเซ็ตข้อมูลตัวอย่าง',
                description: 'ข้อมูลทั้งหมดในโหมด Local จะถูกแทนที่ด้วยข้อมูลตัวอย่างเริ่มต้น',
                warning: 'การดำเนินการนี้ไม่สามารถย้อนกลับได้ แนะนำให้ส่งออกไฟล์ JSON สำรองไว้ก่อน',
                confirmLabel: 'รีเซ็ตข้อมูล',
                data: { kind: 'reset_demo' },
              })
            }
            className="ks-btn-ghost px-3 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <RotateCcw size={13} />
            รีเซ็ตข้อมูลตัวอย่าง
          </button>
        </div>
      </section>

      {/* Invite Member Modal (2 Tabs: @username + Invite Code) */}
      <InviteMemberModal
        key={inviteModalKey}
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        defaultTab={inviteModalTab}
      />

      {/* Edit Member Permission Modal */}
      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={`กำหนดบทบาทและสิทธิ์: @${editingMember?.username || ''}`}
        subtitle={`คลัง: ${activeInventory?.name}`}
        maxWidthClass="sm:max-w-xl"
        autoFocus={false}
      >
        <form onSubmit={handleSubmitEditPermissions} className="space-y-4">
          <RolePermissionsPicker
            currentMembership={currentMembership}
            role={memberRole}
            permissions={memberPerms}
            onChangeRole={(nextRole, clamped) => {
              setMemberRole(nextRole);
              setMemberPerms(clamped);
            }}
            onChangePermissions={setMemberPerms}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-(--border-hairline)">
            <button
              type="button"
              disabled={memberSaveAction.loading}
              onClick={() => setEditingMember(null)}
              className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={memberSaveAction.loading}
              className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {memberSaveAction.loading && <Loader2 size={13} className="animate-spin" />}
              {memberSaveAction.loading ? 'กำลังบันทึก...' : 'บันทึกสิทธิ์สมาชิก'}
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
            if (payload.data?.kind === 'member') {
              removeMember(payload.id);
            } else if (payload.data?.kind === 'inventory') {
              const res = deleteInventory(payload.id);
              if (!res.ok) showToast(res.error || 'ลบคลังไม่สำเร็จ', 'error');
            } else if (payload.data?.kind === 'reset_demo') {
              resetDemoData();
            }
          });
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
