'use client';

import { Lock } from 'lucide-react';
import React from 'react';
import { useInventory } from '@/context/InventoryContext';
import { canAccessTab, canPerformAction, ROLE_META } from '@/lib/permissions';
import type { InventoryPermissionKey, NavTab } from '@/types/inventory';

interface RoleGuardProps {
  tab?: NavTab;
  action?: InventoryPermissionKey;
  fallback?: React.ReactNode;
  showDeniedPage?: boolean;
  children: React.ReactNode;
}

/**
 * RoleGuard — Enforces per-inventory tab access and granular action permissions.
 */
export const RoleGuard: React.FC<RoleGuardProps> = ({
  tab,
  action,
  fallback = null,
  showDeniedPage = false,
  children,
}) => {
  const { currentMembership, activeInventory, setInventorySwitcherOpen } = useInventory();

  const tabAllowed = tab ? canAccessTab(currentMembership, tab) : true;
  const actionAllowed = action ? canPerformAction(currentMembership, action) : true;

  if (!tabAllowed || !actionAllowed) {
    if (showDeniedPage) {
      const roleLabel = currentMembership
        ? ROLE_META[currentMembership.role].label
        : 'ไม่มีบทบาท';
      return (
        <div className="ks-card p-10 text-center space-y-3 max-w-md mx-auto mt-10 animate-ks-enter">
          <Lock size={28} className="mx-auto text-[var(--text-muted)]" />
          <div className="text-base font-semibold">ไม่มีสิทธิ์เข้าถึงส่วนนี้ในคลังปัจจุบัน</div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            คลัง <span className="font-semibold text-[var(--text-primary)]">{activeInventory?.name || '-'}</span>{' '}
            กำหนดบทบาทของคุณเป็น <span className="font-semibold">{roleLabel}</span> ซึ่งยังไม่ได้เปิดสิทธิ์หน้านี้
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setInventorySwitcherOpen(true)}
              className="ks-btn-secondary px-3.5 py-2 text-xs"
            >
              สลับไปยังคลังสินค้าอื่น
            </button>
          </div>
        </div>
      );
    }
    return <>{fallback}</>;
  }

  return <>{children}</>;
};
