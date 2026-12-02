'use client';

import {
  Building2,
  Download,
  Loader2,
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
import { useActionLoading } from '@/lib/useActionLoading';
import {
  canPerformAction,
  countEnabledPermissions,
  getDefaultPermissionsForRole,
  PERMISSION_CATALOG,
  ROLE_META,
} from '@/lib/permissions';
import { type FieldErrors, inviteMemberSchema, validateWithSchema } from '@/schemas';
import type {
  InventoryMember,
  InventoryPermissionKey,
  InventoryRole,
  PermissionMap,
} from '@/types/inventory';

export const SettingsView: React.FC = () => {
  const {
    inventories,
    activeInventory,
    activeMembers,
    currentMembership,
    setInventorySwitcherOpen,
    updateActiveInventory,
    deleteInventory,
    inviteMember,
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

  // Invite / Edit Member Permission Modal State
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<InventoryMember | null>(null);
  const [inviteUsername, setInviteUsername] = useState('');
  const [inviteDisplayName, setInviteDisplayName] = useState('');
  const [memberRole, setMemberRole] = useState<Exclude<InventoryRole, 'owner'>>('staff');
  const [memberPerms, setMemberPerms] = useState<PermissionMap>(() =>
    getDefaultPermissionsForRole('staff')
  );
  const [memberErrors, setMemberErrors] = useState<FieldErrors>({});

  const canManageMembers = canPerformAction(currentMembership, 'manage_members');
  const canManageSettings = canPerformAction(currentMembership, 'manage_settings');
  const isOwner = currentMembership?.role === 'owner';
  const isLastInventory = inventories.length <= 1;

  const openInviteModal = () => {
    setEditingMember(null);
    setInviteUsername('');
    setInviteDisplayName('');
    setMemberRole('staff');
    setMemberPerms(getDefaultPermissionsForRole('staff'));
    setMemberErrors({});
    setMemberModalOpen(true);
  };

  const openEditPermissionsModal = (member: InventoryMember) => {
    if (member.role === 'owner') return;
    setEditingMember(member);
    setInviteUsername(member.username);
    setInviteDisplayName(member.displayName || '');
    setMemberRole(member.role);
    setMemberPerms({ ...member.permissions });
    setMemberErrors({});
    setMemberModalOpen(true);
  };

  const handleRolePresetChange = (nextRole: Exclude<InventoryRole, 'owner'>) => {
    setMemberRole(nextRole);
    setMemberPerms(getDefaultPermissionsForRole(nextRole));
  };

  const togglePermKey = (key: InventoryPermissionKey) => {
    setMemberPerms((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmitMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingMember) {
      await memberSaveAction.run(() => {
        const res = updateMemberPermissions(editingMember.id, {
          role: memberRole,
          permissions: memberPerms,
        });
        if (!res.ok) {
          showToast(res.error || 'อัปเดตสิทธิ์ไม่สำเร็จ', 'error');
          return;
        }
        setMemberModalOpen(false);
      });
      return;
    }

    const parsed = validateWithSchema(inviteMemberSchema, {
      username: inviteUsername,
      displayName: inviteDisplayName || undefined,
      role: memberRole,
      permissions: memberPerms,
    });
    if (!parsed.ok) {
      setMemberErrors(parsed.fieldErrors);
      return;
    }
    await memberSaveAction.run(() => {
      const res = inviteMember(parsed.data);
      if (!res.ok) {
        setMemberErrors({ username: res.error || 'ไม่สามารถเชิญสมาชิกได้' });
        showToast(res.error || 'ไม่สามารถเชิญสมาชิกได้', 'error');
        return;
      }
      setMemberModalOpen(false);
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
            <button
              type="button"
              onClick={openInviteModal}
              className="ks-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 shrink-0"
            >
              <UserPlus size={14} />
              เชิญผู้ใช้เข้าคลัง
            </button>
          </RoleGuard>
        </div>

        <div className="divide-y divide-(--border-hairline)">
          {activeMembers.map((member) => {
            const roleMeta = ROLE_META[member.role];
            const enabledCount =
              member.role === 'owner'
                ? PERMISSION_CATALOG.length
                : countEnabledPermissions(member.permissions);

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
                    {member.status === 'invited' && (
                      <span className="ks-badge ks-badge-warning">รอตอบรับคำเชิญ</span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-(--text-muted)">
                    เปิดใช้งาน {enabledCount} จาก {PERMISSION_CATALOG.length} สิทธิ์ · เชิญโดย @
                    {member.invitedBy}
                  </div>
                </div>

                {canManageMembers && member.role !== 'owner' && (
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

      {/* Invite / Granular Permission Editor Modal */}
      <Modal
        open={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title={
          editingMember
            ? `กำหนดบทบาทและสิทธิ์: @${editingMember.username}`
            : 'เชิญผู้ใช้เข้าร่วมคลังสินค้า'
        }
        subtitle={`คลัง: ${activeInventory?.name}`}
        maxWidthClass="sm:max-w-xl"
        autoFocus={!editingMember}
      >
        <form onSubmit={handleSubmitMember} className="space-y-4">
          {!editingMember && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <FormLabel required>Username หรืออีเมลผู้รับเชิญ</FormLabel>
                <input
                  type="text"
                  value={inviteUsername}
                  onChange={(e) => setInviteUsername(e.target.value)}
                  placeholder="เช่น somchai_wh หรือ name@shop.com"
                  className="ks-input font-mono-num"
                />
                <FieldError message={memberErrors.username} />
              </div>
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  ชื่อแสดง (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={inviteDisplayName}
                  onChange={(e) => setInviteDisplayName(e.target.value)}
                  placeholder="เช่น สมชาย (กะบ่าย)"
                  className="ks-input"
                />
              </div>
            </div>
          )}

          {/* Base Role Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-(--text-secondary)">
              บทบาทหน้าที่เริ่มต้น (Role Preset)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(['manager', 'staff', 'viewer'] as const).map((r) => {
                const active = memberRole === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleRolePresetChange(r)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-(--text-primary) bg-(--bg-subtle)'
                        : 'border-(--border-hairline) hover:border-(--border-strong)'
                    }`}
                  >
                    <div className="text-xs font-semibold">{ROLE_META[r].label}</div>
                    <div className="mt-0.5 text-[10.5px] text-(--text-muted) leading-snug">
                      {ROLE_META[r].description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Granular Permission Checkboxes */}
          <div className="space-y-2 pt-2 border-t border-(--border-hairline)">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                กำหนดสิทธิ์การแก้ไขรายข้อ ({countEnabledPermissions(memberPerms)}/
                {PERMISSION_CATALOG.length})
              </span>
              <span className="text-[11px] text-(--text-muted)">
                ติ๊กปรับเพิ่มหรือลดจากค่าเริ่มต้นได้อิสระ
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PERMISSION_CATALOG.map((perm) => (
                <label
                  key={perm.key}
                  className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                    memberPerms[perm.key]
                      ? 'border-(--border-strong) bg-(--bg-subtle)'
                      : 'border-(--border-hairline) opacity-75'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={memberPerms[perm.key]}
                    onChange={() => togglePermKey(perm.key)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-(--text-primary)"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-(--text-primary)">
                      {perm.label}
                    </span>
                    <span className="block text-[10.5px] text-(--text-muted) leading-snug">
                      {perm.description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-(--border-hairline)">
            <button
              type="button"
              disabled={memberSaveAction.loading}
              onClick={() => setMemberModalOpen(false)}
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
              {memberSaveAction.loading
                ? 'กำลังบันทึก...'
                : editingMember
                ? 'บันทึกสิทธิ์สมาชิก'
                : 'ส่งคำเชิญและกำหนดสิทธิ์'}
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
