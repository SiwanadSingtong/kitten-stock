'use client';

import { Lock } from 'lucide-react';
import React from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import {
  countEnabledPermissions,
  getDefaultPermissionsForRole,
  getGrantablePermissions,
  getInvitableRoles,
  PERMISSION_CATALOG,
  ROLE_META,
} from '@/lib/permissions';
import type {
  InvitableRole,
  InventoryMember,
  InventoryPermissionKey,
  PermissionMap,
} from '@/types/inventory';

interface RolePermissionsPickerProps {
  currentMembership: InventoryMember | null;
  role: InvitableRole;
  permissions: PermissionMap;
  onChangeRole: (role: InvitableRole, defaultClampedPerms: PermissionMap) => void;
  onChangePermissions: (permissions: PermissionMap) => void;
}

const ALL_INVITABLE_ROLES: InvitableRole[] = ['manager', 'staff', 'viewer'];

export const RolePermissionsPicker: React.FC<RolePermissionsPickerProps> = ({
  currentMembership,
  role,
  permissions,
  onChangeRole,
  onChangePermissions,
}) => {
  const allowedRoles = getInvitableRoles(currentMembership);
  const grantablePerms = getGrantablePermissions(currentMembership);

  const clampPerms = (raw: PermissionMap): PermissionMap => ({
    view_cost_price: Boolean(raw.view_cost_price && grantablePerms.view_cost_price),
    manage_products: Boolean(raw.manage_products && grantablePerms.manage_products),
    stock_in: Boolean(raw.stock_in && grantablePerms.stock_in),
    stock_out: Boolean(raw.stock_out && grantablePerms.stock_out),
    stock_adjust: Boolean(raw.stock_adjust && grantablePerms.stock_adjust),
    manage_categories: Boolean(raw.manage_categories && grantablePerms.manage_categories),
    manage_suppliers: Boolean(raw.manage_suppliers && grantablePerms.manage_suppliers),
    export_data: Boolean(raw.export_data && grantablePerms.export_data),
    manage_members: Boolean(raw.manage_members && grantablePerms.manage_members),
    manage_settings: Boolean(raw.manage_settings && grantablePerms.manage_settings),
  });

  const handleSelectRole = (nextRole: InvitableRole) => {
    if (!allowedRoles.includes(nextRole)) return;
    onChangeRole(nextRole, clampPerms(getDefaultPermissionsForRole(nextRole)));
  };

  const togglePermKey = (key: InventoryPermissionKey) => {
    if (!grantablePerms[key]) return;
    onChangePermissions({
      ...permissions,
      [key]: !permissions[key],
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-(--text-secondary)">
          บทบาทหน้าที่เริ่มต้น (Role Preset)
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {ALL_INVITABLE_ROLES.map((r) => {
            const active = role === r;
            const roleAllowed = allowedRoles.includes(r);
            return (
              <Tooltip
                key={r}
                content="เฉพาะเจ้าของคลังเท่านั้นที่สามารถกำหนดบทบาทผู้จัดการคลังได้"
                disabled={roleAllowed}
                className="w-full"
              >
                <button
                  type="button"
                  disabled={!roleAllowed}
                  onClick={() => handleSelectRole(r)}
                  className={`w-full h-full rounded-lg border p-2.5 text-left transition-colors ${
                    !roleAllowed
                      ? 'border-(--border-hairline) bg-(--bg-subtle) opacity-55 cursor-not-allowed'
                      : active
                      ? 'border-(--text-primary) bg-(--bg-subtle)'
                      : 'border-(--border-hairline) hover:border-(--border-strong)'
                  }`}
                >
                  <div className="text-xs font-semibold flex items-center justify-between gap-1">
                    <span>{ROLE_META[r].label}</span>
                    {!roleAllowed && <Lock size={11} className="text-(--text-muted) shrink-0" />}
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-(--text-muted) leading-snug">
                    {ROLE_META[r].description}
                  </div>
                </button>
              </Tooltip>
            );
          })}
        </div>
      </div>

      <div className="space-y-2 pt-2 border-t border-(--border-hairline)">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-semibold">
            กำหนดสิทธิ์การแก้ไขรายข้อ ({countEnabledPermissions(permissions)}/
            {PERMISSION_CATALOG.length})
          </span>
          <span className="text-[11px] text-(--text-muted)">
            มอบสิทธิ์ได้สูงสุดไม่เกินสิทธิ์ที่คุณมี
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PERMISSION_CATALOG.map((perm) => {
            const allowed = grantablePerms[perm.key];
            const checked = Boolean(permissions[perm.key] && allowed);
            return (
              <Tooltip
                key={perm.key}
                content="คุณไม่มีสิทธิ์นี้ จึงมอบให้ผู้อื่นไม่ได้"
                disabled={allowed}
                className="w-full"
              >
                <label
                  className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                    !allowed
                      ? 'border-(--border-hairline) bg-(--bg-subtle) opacity-50 cursor-not-allowed'
                      : checked
                      ? 'border-(--border-strong) bg-(--bg-subtle) cursor-pointer'
                      : 'border-(--border-hairline) opacity-80 hover:opacity-100 cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!allowed}
                    onChange={() => togglePermKey(perm.key)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-(--text-primary) disabled:cursor-not-allowed"
                  />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 text-xs font-medium text-(--text-primary)">
                      <span>{perm.label}</span>
                      {!allowed && <Lock size={11} className="text-(--text-muted) shrink-0" />}
                    </span>
                    <span className="block text-[10.5px] text-(--text-muted) leading-snug">
                      {perm.description}
                    </span>
                  </span>
                </label>
              </Tooltip>
            );
          })}
        </div>
      </div>
    </div>
  );
};
