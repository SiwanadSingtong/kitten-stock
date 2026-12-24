'use client';

import {
  ArrowLeftRight,
  Building2,
  ChevronsUpDown,
  ClipboardCheck,
  CloudCheck,
  LayoutDashboard,
  LogOut,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  Tags,
  Truck,
} from 'lucide-react';
import { motion } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useEffect, useMemo, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { DemoOnboardingTour } from '@/components/onboarding/DemoOnboardingTour';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Tooltip, TooltipProvider } from '@/components/ui/Tooltip';
import { useInventory } from '@/context/InventoryContext';
import { formatCompactCurrency, getProductStockHealth } from '@/lib/format';
import { canPerformAction, ROLE_META } from '@/lib/permissions';
import type { NavTab } from '@/types/inventory';

interface AppShellProps {
  onOpenSearch: () => void;
  children: React.ReactNode;
}

const SIDEBAR_COLLAPSE_KEY = 'kitten_stock_sidebar_collapsed_v1';

interface NavItemConfig {
  id: NavTab;
  href: string;
  label: string;
  shortLabel: string;
  hotkey: string;
  icon: React.ElementType;
  count?: number;
  urgent?: boolean;
}

export const AppShell: React.FC<AppShellProps> = ({ onOpenSearch, children }) => {
  const pathname = usePathname();
  const {
    activeInventory,
    inventories,
    currentMembership,
    myPendingInvitations,
    setInventorySwitcherOpen,
    products,
    movements,
    categories,
    suppliers,
    theme,
    toggleTheme,
    authUser,
    syncStatus,
    signOut,
  } = useInventory();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
  });

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      return next;
    });
  };

  // Prevent mouse wheel from incrementing/decrementing focused number inputs
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && active.type === 'number') {
        e.preventDefault();
        active.blur();
      }
    };
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, []);

  const lowOrOutCount = useMemo(() => {
    return products.filter((p) => {
      const h = getProductStockHealth(p);
      return h === 'low_stock' || h === 'out_of_stock';
    }).length;
  }, [products]);

  const totalRetailValue = useMemo(
    () => products.reduce((sum, p) => sum + p.stockQty * p.sellingPrice, 0),
    [products]
  );

  const totalCostValue = useMemo(
    () => products.reduce((sum, p) => sum + p.stockQty * p.costPrice, 0),
    [products]
  );

  const canViewCost = canPerformAction(currentMembership, 'view_cost_price');

  const navGroups: Array<{ groupLabel: string; items: NavItemConfig[] }> = [
    {
      groupLabel: 'ภาพรวม',
      items: [
        {
          id: 'overview',
          href: '/',
          label: 'ภาพรวมคลังสินค้า',
          shortLabel: 'ภาพรวม',
          hotkey: '1',
          icon: LayoutDashboard,
        },
      ],
    },
    {
      groupLabel: 'สต็อก & ความเคลื่อนไหว',
      items: [
        {
          id: 'products',
          href: '/products',
          label: 'รายการสินค้า & SKU',
          shortLabel: 'สินค้า',
          hotkey: '2',
          icon: Package,
          count: lowOrOutCount > 0 ? lowOrOutCount : products.length,
          urgent: lowOrOutCount > 0,
        },
        {
          id: 'movements',
          href: '/movements',
          label: 'รับเข้า - เบิกออก',
          shortLabel: 'เคลื่อนไหว',
          hotkey: '3',
          icon: ArrowLeftRight,
          count: movements.length,
        },
        {
          id: 'stock_count',
          href: '/stock-count',
          label: 'ตรวจนับสต็อก',
          shortLabel: 'ตรวจนับ',
          hotkey: '4',
          icon: ClipboardCheck,
        },
      ],
    },
    {
      groupLabel: 'โครงสร้าง & คู่ค้า',
      items: [
        {
          id: 'categories',
          href: '/categories',
          label: 'หมวดหมู่ & จุดจัดเก็บ',
          shortLabel: 'หมวดหมู่',
          hotkey: '5',
          icon: Tags,
          count: categories.length,
        },
        {
          id: 'suppliers',
          href: '/suppliers',
          label: 'ซัพพลายเออร์',
          shortLabel: 'คู่ค้า',
          hotkey: '6',
          icon: Truck,
          count: suppliers.length,
        },
      ],
    },
    {
      groupLabel: 'ระบบ & การตั้งค่า',
      items: [
        {
          id: 'settings',
          href: '/settings',
          label: 'ตั้งค่า & สมาชิก',
          shortLabel: 'ตั้งค่า',
          hotkey: '7',
          icon: Settings,
        },
      ],
    },
  ];

  const flatNavItems = navGroups.flatMap((g) => g.items);
  const mobileNavItems = flatNavItems.filter((item) => item.id !== 'settings');

  const isRouteActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  const roleBadge = currentMembership ? ROLE_META[currentMembership.role] : null;
  const pendingInviteCount = myPendingInvitations.length;
  const hasPendingInvites = pendingInviteCount > 0;

  return (
    <TooltipProvider delayDuration={180}>
      <div className="min-h-dvh flex flex-col lg:flex-row bg-(--bg-canvas) text-(--text-primary)">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:shrink-0 lg:flex-col border-r border-(--border-hairline) bg-(--bg-surface) sticky top-0 h-dvh transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed ? 'lg:w-18' : 'lg:w-60'
        }`}
      >
        {/* Edge-Mounted Collapse / Expand Toggle */}
        <div className="absolute -right-3.5 top-5 z-20">
          <Tooltip
            content={collapsed ? 'ขยายแถบเมนูด้านข้าง' : 'ย่อแถบเมนูด้านข้าง'}
            side="right"
          >
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'ขยายแถบเมนูด้านข้าง' : 'ย่อแถบเมนูด้านข้าง'}
              aria-expanded={!collapsed}
              className="flex items-center justify-center h-7 w-7 rounded-full border border-(--border-strong) bg-(--bg-surface) text-(--text-secondary) shadow-sm hover:text-(--text-primary) hover:bg-(--bg-hover) transition-colors"
            >
              {collapsed ? <PanelLeftOpen size={13} /> : <PanelLeftClose size={13} />}
            </button>
          </Tooltip>
        </div>

        {/* Brand Header */}
        <div
          className={`pt-4 pb-2.5 flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
          }`}
        >
          <Tooltip content="KITTEN — Stock & Inventory" side="right" disabled={!collapsed}>
            <Link
              href="/"
              className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'gap-2.5'}`}
            >
              <BrandLogo size={32} />
              {!collapsed && (
                <div className="min-w-0">
                  <div className="font-editorial text-xl leading-none tracking-tight whitespace-nowrap">
                    KITTEN
                  </div>
                  <div className="text-[9.5px] uppercase tracking-[0.14em] text-(--text-muted) mt-0.5 whitespace-nowrap">
                    Stock Vault
                  </div>
                </div>
              )}
            </Link>
          </Tooltip>

          {!collapsed && (
            <span
              className={`ks-badge shrink-0 ${
                syncStatus === 'synced' ? 'ks-badge-positive' : 'ks-badge-neutral'
              }`}
            >
              {syncStatus === 'synced' ? (
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-60" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-current" />
                </span>
              ) : (
                <CloudCheck size={11} />
              )}
              {syncStatus === 'synced' ? 'Synced' : 'Local'}
            </span>
          )}
        </div>

        {/* Inventory Switcher Popup Trigger */}
        <div data-tour="inventory-switcher" className={collapsed ? 'px-2.5 mb-2' : 'px-3.5 mb-2'}>
          <Tooltip
            content={
              hasPendingInvites
                ? `เลือกคลังสินค้า (${activeInventory?.name || '-'}) · มี ${pendingInviteCount} คำเชิญรอตอบรับ`
                : `เลือกคลังสินค้า (${activeInventory?.name || '-'})`
            }
            side="right"
            disabled={!collapsed}
            className="w-full flex"
          >
            <button
              type="button"
              onClick={() => setInventorySwitcherOpen(true)}
              aria-label={
                hasPendingInvites
                  ? `เลือกคลังสินค้า (${activeInventory?.name || '-'}) มี ${pendingInviteCount} คำเชิญรอตอบรับ`
                  : `เลือกคลังสินค้า (${activeInventory?.name || '-'})`
              }
              className={`relative w-full flex items-center rounded-lg border bg-(--bg-subtle) hover:border-(--border-strong) transition-colors text-left ${
                hasPendingInvites ? 'border-(--bar-rose)/45' : 'border-(--border-hairline)'
              } ${collapsed ? 'justify-center p-2' : 'justify-between gap-2 px-2.5 py-2'}`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Building2 size={15} className="shrink-0 text-(--text-secondary)" />
                {!collapsed && (
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-(--text-primary) truncate">
                      {activeInventory?.name || 'เลือกคลังสินค้า'}
                    </span>
                    <span className="block text-[10px] text-(--text-muted) truncate">
                      {activeInventory?.code} · {inventories.length} คลัง
                      {roleBadge ? ` · ${currentMembership?.role}` : ''}
                    </span>
                  </span>
                )}
              </span>
              {!collapsed && (
                <span className="flex items-center gap-1.5 shrink-0">
                  {hasPendingInvites && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-(--pastel-rose-bg) px-1 text-[10px] font-mono-num font-bold text-(--pastel-rose-text)">
                      {pendingInviteCount}
                    </span>
                  )}
                  <ChevronsUpDown size={13} className="text-(--text-muted)" />
                </span>
              )}
              {!collapsed && hasPendingInvites && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 flex h-2.5 w-2.5"
                >
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-(--bar-rose) opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-(--bar-rose) ring-2 ring-(--bg-surface)" />
                </span>
              )}
              {collapsed && hasPendingInvites && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-(--bar-rose) px-1 text-[9.5px] font-mono-num font-bold text-white ring-2 ring-(--bg-surface)"
                >
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-(--bar-rose) opacity-60" />
                  <span className="relative">{pendingInviteCount}</span>
                </span>
              )}
            </button>
          </Tooltip>
        </div>

        {/* Search Trigger */}
        <div data-tour="quick-search" className={collapsed ? 'px-2.5 mb-2' : 'px-3.5 mb-2.5'}>
          <Tooltip content="ค้นหาทั้งคลัง (Ctrl + K)" side="right" disabled={!collapsed} className="w-full flex">
            <button
              type="button"
              onClick={onOpenSearch}
              className={`w-full flex items-center rounded-md border border-(--border-hairline) bg-(--bg-subtle) text-xs text-(--text-secondary) hover:border-(--border-strong) transition-colors ${
                collapsed ? 'justify-center p-2' : 'justify-between gap-2 px-2.5 py-1.5'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Search size={14} className="shrink-0" />
                {!collapsed && <span className="whitespace-nowrap">ค้นหาสินค้า / SKU...</span>}
              </span>
              {!collapsed && <kbd className="ks-kbd">Ctrl K</kbd>}
            </button>
          </Tooltip>
        </div>

        {/* Primary Navigation */}
        <nav
          data-tour="sidebar-nav"
          className={`flex-1 min-h-0 py-1 space-y-3 overflow-y-auto overflow-x-hidden overscroll-contain ${
            collapsed ? 'px-2' : 'px-2.5'
          }`}
          aria-label="เมนูหลัก"
        >
          {navGroups.map((group) => (
            <div key={group.groupLabel} className="space-y-0.5">
              {!collapsed ? (
                <div className="px-3 pt-1 pb-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-(--text-muted) whitespace-nowrap">
                  {group.groupLabel}
                </div>
              ) : (
                <div className="mx-2 my-1 h-px bg-(--border-hairline)" />
              )}

              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.href);
                return (
                  <RoleGuard key={item.id} tab={item.id}>
                    <Tooltip
                      content={`${item.label} (Alt + ${item.hotkey})`}
                      side="right"
                      disabled={!collapsed}
                      className="w-full flex"
                    >
                      <Link
                        href={item.href}
                        className={`relative w-full flex items-center rounded-md text-[14px] transition-colors ${
                          collapsed ? 'justify-center py-2.5 px-2' : 'justify-between px-3 py-2'
                        } ${
                          active
                            ? 'font-semibold text-(--text-primary)'
                            : 'font-medium text-(--text-secondary) hover:bg-(--bg-hover) hover:text-(--text-primary)'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="ks-sidebar-active-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-md bg-(--bg-active)"
                          />
                        )}
                        <span className="relative z-10 inline-flex items-center gap-2.5 min-w-0">
                          <Icon size={17} strokeWidth={active ? 2.2 : 1.8} className="shrink-0" />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </span>

                        {!collapsed && typeof item.count === 'number' && item.count > 0 && (
                          <span
                            className={`relative z-10 font-mono-num text-[11px] shrink-0 ${
                              item.urgent
                                ? 'ks-badge ks-badge-warning px-1.5 py-0 text-[10px]'
                                : 'text-(--text-muted)'
                            }`}
                          >
                            {item.count}
                          </span>
                        )}

                        {collapsed && item.urgent && (
                          <span className="absolute top-1.5 right-2 z-10 h-1.5 w-1.5 rounded-full bg-(--bar-ochre)" />
                        )}
                      </Link>
                    </Tooltip>
                  </RoleGuard>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Sidebar User & Controls */}
        <div
          className={`border-t border-(--border-hairline) space-y-2 ${
            collapsed ? 'p-2' : 'p-3'
          }`}
        >
          {!collapsed && (
            <div className="rounded-md border border-(--border-hairline) bg-(--bg-subtle) px-2.5 py-2">
              <div className="text-xs font-semibold font-mono-num truncate">
                @{authUser?.username || 'kitten_owner'}
              </div>
              <div className="text-[10.5px] text-(--text-muted) truncate">
                {roleBadge ? roleBadge.label : 'โหมด Local Demo'}
              </div>
            </div>
          )}

          <div
            className={`flex items-center pt-1 border-t border-(--border-hairline) ${
              collapsed ? 'flex-col gap-1' : 'justify-between gap-1'
            }`}
          >
            <Tooltip content="ออกจากระบบ" side={collapsed ? 'right' : 'top'} className={collapsed ? 'inline-flex' : 'flex-1 flex'}>
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label="ออกจากระบบ"
                className={`inline-flex items-center rounded-md text-[14px] font-medium text-(--text-secondary) hover:bg-(--bg-hover) hover:text-(--pastel-rose-text) transition-colors ${
                  collapsed ? 'justify-center py-2.5 px-2' : 'flex-1 gap-2.5 px-3 py-2'
                }`}
              >
                <LogOut size={17} />
                {!collapsed && <span className="whitespace-nowrap">ออกจากระบบ</span>}
              </button>
            </Tooltip>

            <Tooltip content={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'} side={collapsed ? 'right' : 'top'}>
              <button
                type="button"
                data-tour="theme-toggle"
                onClick={toggleTheme}
                aria-label="สลับโหมดสีสว่าง/มืด"
                className="ks-btn-ghost p-2.5"
              >
                {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>
            </Tooltip>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 border-b border-(--border-hairline) bg-(--bg-surface)/95 backdrop-blur-md pt-safe">
        <div className="flex items-center justify-between h-14 px-3 gap-2">
          <button
            type="button"
            onClick={() => setInventorySwitcherOpen(true)}
            aria-label={
              hasPendingInvites
                ? `เลือกคลังสินค้า (${activeInventory?.name || '-'}) มี ${pendingInviteCount} คำเชิญรอตอบรับ`
                : `เลือกคลังสินค้า (${activeInventory?.name || '-'})`
            }
            className={`relative flex items-center gap-2 min-w-0 rounded-md border bg-(--bg-subtle) px-2.5 py-1.5 transition-colors ${
              hasPendingInvites ? 'border-(--bar-rose)/45' : 'border-(--border-hairline)'
            }`}
          >
            <BrandLogo size={26} />
            <div className="min-w-0 text-left">
              <div className="text-xs font-semibold truncate max-w-33.75">
                {activeInventory?.name || 'เลือกคลัง'}
              </div>
              <div className="text-[10px] font-mono-num text-(--text-muted)">
                {formatCompactCurrency(canViewCost ? totalCostValue : totalRetailValue)}
              </div>
            </div>
            {hasPendingInvites && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-(--pastel-rose-bg) px-1 text-[10px] font-mono-num font-bold text-(--pastel-rose-text)">
                {pendingInviteCount}
              </span>
            )}
            <ChevronsUpDown size={13} className="shrink-0 text-(--text-muted)" />
            {hasPendingInvites && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 flex h-2.5 w-2.5"
              >
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-(--bar-rose) opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-(--bar-rose) ring-2 ring-(--bg-surface)" />
              </span>
            )}
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="ค้นหาด่วน"
              className="ks-btn-ghost flex h-9 w-9 items-center justify-center"
            >
              <Search size={17} />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="สลับโหมดสว่าง/มืด"
              className="ks-btn-ghost flex h-9 w-9 items-center justify-center"
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <Link
              href="/settings"
              aria-label="ตั้งค่าและสมาชิก"
              className={`ks-btn-ghost flex h-9 w-9 items-center justify-center ${
                isRouteActive('/settings') ? 'text-(--text-primary) bg-(--bg-active)' : ''
              }`}
            >
              <Settings size={17} />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-24 lg:pb-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-10 pt-5 sm:pt-8">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="เมนูหลักมือถือ"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-(--border-hairline) bg-(--bg-surface)/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-6 h-15 px-0.5">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item.href);
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-12 transition-colors ${
                  active ? 'text-(--text-primary)' : 'text-(--text-muted)'
                }`}
              >
                <Icon size={19} strokeWidth={active ? 2.2 : 1.7} />
                <span
                  className={`text-[10px] leading-tight truncate max-w-full px-0.5 ${
                    active ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  {item.shortLabel}
                </span>
                {item.urgent && (
                  <span className="absolute top-2 right-3 h-1.5 w-1.5 rounded-full bg-(--bar-ochre)" />
                )}
              </Link>
            );
          })}
        </div>
      </nav>
      <DemoOnboardingTour />
    </div>
    </TooltipProvider>
  );
};
