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
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import React, { useMemo, useState } from 'react';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { useInventory } from '@/context/InventoryContext';
import { formatCompactCurrency, formatCurrency, getProductStockHealth } from '@/lib/format';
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
  ];

  const flatNavItems = navGroups.flatMap((g) => g.items);

  const isRouteActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  const roleBadge = currentMembership ? ROLE_META[currentMembership.role] : null;

  return (
    <div className="min-h-[100dvh] flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`relative hidden lg:flex lg:shrink-0 lg:flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] sticky top-0 h-[100dvh] transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          collapsed ? 'lg:w-[5rem]' : 'lg:w-64'
        }`}
      >
        {/* Edge-Mounted Collapse / Expand Toggle */}
        <button
          type="button"
          onClick={toggleCollapsed}
          title={collapsed ? 'ขยายแถบเมนูด้านข้าง' : 'ย่อแถบเมนูด้านข้าง'}
          aria-label={collapsed ? 'ขยายแถบเมนูด้านข้าง' : 'ย่อแถบเมนูด้านข้าง'}
          aria-expanded={!collapsed}
          className="flex items-center justify-center absolute -right-3.5 top-6 z-20 h-7 w-7 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-sm hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          {collapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
        </button>

        {/* Brand Header */}
        <div
          className={`pt-5 pb-3.5 flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <Link
            href="/"
            title="KITTEN — Stock & Inventory"
            className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'gap-2.5'}`}
          >
            <img
              src="/icon.svg"
              alt="Kitten Stock"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0"
            />
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-editorial text-2xl leading-none tracking-tight whitespace-nowrap">
                  KITTEN
                </div>
                <div className="text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)] mt-0.5 whitespace-nowrap">
                  Stock Vault
                </div>
              </div>
            )}
          </Link>

          {!collapsed && (
            <span
              className={`ks-badge shrink-0 ${
                syncStatus === 'synced' ? 'ks-badge-positive' : 'ks-badge-neutral'
              }`}
            >
              {syncStatus === 'synced' && <CloudCheck size={12} />}
              {syncStatus === 'synced' ? 'Synced' : 'Local'}
            </span>
          )}
        </div>

        {/* Inventory Switcher Popup Trigger */}
        <div className={collapsed ? 'px-3 mb-2.5' : 'px-4 mb-2.5'}>
          <button
            type="button"
            onClick={() => setInventorySwitcherOpen(true)}
            title={`เลือกคลังสินค้า (ปัจจุบัน: ${activeInventory?.name || '-'})`}
            className={`w-full flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] transition-colors text-left ${
              collapsed ? 'justify-center p-2.5' : 'justify-between gap-2 px-3 py-2.5'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Building2 size={17} className="shrink-0 text-[var(--text-secondary)]" />
              {!collapsed && (
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-[var(--text-primary)] truncate">
                    {activeInventory?.name || 'เลือกคลังสินค้า'}
                  </span>
                  <span className="block text-[11px] text-[var(--text-muted)] truncate">
                    {activeInventory?.code} · {inventories.length} คลัง
                    {roleBadge ? ` · ${currentMembership?.role}` : ''}
                  </span>
                </span>
              )}
            </span>
            {!collapsed && <ChevronsUpDown size={15} className="shrink-0 text-[var(--text-muted)]" />}
          </button>
        </div>

        {/* Search Trigger */}
        <div className={collapsed ? 'px-3 mb-2.5' : 'px-4 mb-3'}>
          <button
            type="button"
            onClick={onOpenSearch}
            title="ค้นหาทั้งคลัง (Ctrl + K)"
            className={`w-full flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] transition-colors ${
              collapsed ? 'justify-center p-2.5' : 'justify-between gap-2 px-3 py-2.5'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Search size={16} className="shrink-0" />
              {!collapsed && <span className="whitespace-nowrap">ค้นหาสินค้า / SKU...</span>}
            </span>
            {!collapsed && <kbd className="ks-kbd">Ctrl K</kbd>}
          </button>
        </div>

        {/* Primary Navigation */}
        <nav
          className={`flex-1 py-1 space-y-3.5 overflow-y-auto overflow-x-hidden ${
            collapsed ? 'px-2.5' : 'px-3'
          }`}
          aria-label="เมนูหลัก"
        >
          {navGroups.map((group) => (
            <div key={group.groupLabel} className="space-y-1">
              {!collapsed ? (
                <div className="px-3 pt-1 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] whitespace-nowrap">
                  {group.groupLabel}
                </div>
              ) : (
                <div className="mx-2 my-1.5 h-px bg-[var(--border-hairline)]" />
              )}

              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.href);
                return (
                  <RoleGuard key={item.id} tab={item.id}>
                    <Link
                      href={item.href}
                      title={`${item.label} (Alt + ${item.hotkey})`}
                      className={`relative w-full flex items-center rounded-md text-sm transition-colors ${
                        collapsed ? 'justify-center py-2.5 px-2' : 'justify-between px-3 py-2.5'
                      } ${
                        active
                          ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)]'
                          : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 min-w-0">
                        <Icon size={19} strokeWidth={active ? 2.2 : 1.8} className="shrink-0" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </span>

                      {!collapsed && typeof item.count === 'number' && item.count > 0 && (
                        <span
                          className={`font-mono-num text-xs shrink-0 ${
                            item.urgent
                              ? 'ks-badge ks-badge-warning px-1.5 py-0 text-[10.5px]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}

                      {collapsed && item.urgent && (
                        <span className="absolute top-2 right-2.5 h-1.5 w-1.5 rounded-full bg-[var(--bar-ochre)]" />
                      )}
                    </Link>
                  </RoleGuard>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Sidebar Summary & Controls */}
        <div
          className={`border-t border-[var(--border-hairline)] space-y-2.5 ${
            collapsed ? 'p-2.5' : 'p-4'
          }`}
        >
          {!collapsed && (
            <Link
              href="/products"
              className="block w-full text-left rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-3 hover:border-[var(--border-strong)] transition-colors"
            >
              <div className="text-xs text-[var(--text-secondary)]">
                {canViewCost ? 'มูลค่าสต็อกตามทุน' : 'มูลค่าสต็อกราคาขาย'}
              </div>
              <div className="mt-0.5 text-lg font-semibold font-mono-num tracking-tight">
                {formatCurrency(canViewCost ? totalCostValue : totalRetailValue)}
              </div>
            </Link>
          )}

          {!collapsed && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold font-mono-num truncate">
                  @{authUser?.username || 'kitten_owner'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {roleBadge ? roleBadge.label : 'โหมด Local Demo'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                title="ออกจากระบบ"
                aria-label="ออกจากระบบ"
                className="ks-btn-ghost p-1.5 hover:text-[var(--pastel-rose-text)] shrink-0"
              >
                <LogOut size={16} />
              </button>
            </div>
          )}

          <div
            className={`flex items-center pt-1.5 border-t border-[var(--border-hairline)] ${
              collapsed ? 'flex-col gap-1.5' : 'justify-between gap-1.5'
            }`}
          >
            <RoleGuard tab="settings">
              <Link
                href="/settings"
                title="ตั้งค่า & สิทธิ์สมาชิก"
                className={`inline-flex items-center rounded-md text-xs font-medium transition-colors ${
                  collapsed ? 'justify-center p-2.5' : 'flex-1 gap-2 px-2.5 py-2'
                } ${
                  isRouteActive('/settings')
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Settings size={18} />
                {!collapsed && <span className="whitespace-nowrap">ตั้งค่า & สมาชิก</span>}
              </Link>
            </RoleGuard>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="สลับโหมดสีสว่าง/มืด"
              title="สลับโหมดสว่าง / มืด"
              className="ks-btn-ghost p-2.5"
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md pt-safe">
        <div className="flex items-center justify-between h-14 px-3 gap-2">
          <button
            type="button"
            onClick={() => setInventorySwitcherOpen(true)}
            className="flex items-center gap-2 min-w-0 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5"
          >
            <img
              src="/icon.svg"
              alt="Kitten Stock"
              width={24}
              height={24}
              className="h-6 w-6 shrink-0"
            />
            <div className="min-w-0 text-left">
              <div className="text-xs font-semibold truncate max-w-[135px]">
                {activeInventory?.name || 'เลือกคลัง'}
              </div>
              <div className="text-[10px] font-mono-num text-[var(--text-muted)]">
                {formatCompactCurrency(canViewCost ? totalCostValue : totalRetailValue)}
              </div>
            </div>
            <ChevronsUpDown size={13} className="shrink-0 text-[var(--text-muted)]" />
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
                isRouteActive('/settings') ? 'text-[var(--text-primary)] bg-[var(--bg-active)]' : ''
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
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-6 h-15 px-0.5">
          {flatNavItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item.href);
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] transition-colors ${
                  active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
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
                  <span className="absolute top-2 right-3 h-1.5 w-1.5 rounded-full bg-[var(--bar-ochre)]" />
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
