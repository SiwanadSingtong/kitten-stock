'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { SWRConfig } from 'swr';
import { AppShell } from '@/components/layout/AppShell';
import { InventorySwitcherModal } from '@/components/modals/InventorySwitcherModal';
import { QuickCommandModal } from '@/components/modals/QuickCommandModal';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Toast } from '@/components/ui/Toast';
import { useInventory } from '@/context/InventoryContext';
import { InventoryProvider } from '@/context/InventoryProvider';
import { AuthView } from '@/views/auth/AuthView';

const ALT_ROUTE_MAP: Record<string, string> = {
  '1': '/',
  '2': '/products',
  '3': '/movements',
  '4': '/stock-count',
  '5': '/categories',
  '6': '/suppliers',
};

const PENDING_JOIN_CODE_KEY = 'kitten_stock_pending_join_code_v1';

const WorkspaceGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const {
    isInitialized,
    authUser,
    authLoading,
    localGuestMode,
    setInventorySwitcherOpen,
    setPendingJoinCode,
  } = useInventory();
  const [searchOpen, setSearchOpen] = useState(false);

  const showingWorkspace = Boolean(authUser || localGuestMode) && !authLoading && isInitialized;

  // Capture ?code=... when unauthenticated user opens /join?code=KTN-... and restore after login
  useEffect(() => {
    if (typeof window === 'undefined' || !isInitialized || authLoading) return;
    if (!authUser) {
      const params = new URLSearchParams(window.location.search);
      const codeFromUrl = params.get('code');
      if (window.location.pathname === '/join' && codeFromUrl) {
        sessionStorage.setItem(PENDING_JOIN_CODE_KEY, codeFromUrl);
      }
      return;
    }
    const savedCode = sessionStorage.getItem(PENDING_JOIN_CODE_KEY);
    if (savedCode) {
      sessionStorage.removeItem(PENDING_JOIN_CODE_KEY);
      setPendingJoinCode(savedCode);
      setInventorySwitcherOpen(true);
    }
  }, [authLoading, authUser, isInitialized, setInventorySwitcherOpen, setPendingJoinCode]);

  useEffect(() => {
    if (!showingWorkspace) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setInventorySwitcherOpen(true);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && ALT_ROUTE_MAP[e.key]) {
        e.preventDefault();
        router.push(ALT_ROUTE_MAP[e.key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showingWorkspace, router, setInventorySwitcherOpen]);

  if (!isInitialized || authLoading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-3 bg-(--bg-canvas) text-xs text-(--text-muted)">
        <BrandLogo size={44} className="animate-pulse" />
        <span>กำลังเปิดระบบคลังสินค้า Kitten Stock...</span>
      </div>
    );
  }

  if (!authUser && !localGuestMode) {
    return (
      <>
        <AuthView />
        <Toast />
      </>
    );
  }

  return (
    <>
      <AppShell onOpenSearch={() => setSearchOpen(true)}>{children}</AppShell>
      <InventorySwitcherModal />
      <QuickCommandModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <Toast />
    </>
  );
};

export const WorkspaceFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <SWRConfig
      value={{
        revalidateIfStale: false,
        revalidateOnFocus: false,
        keepPreviousData: true,
        dedupingInterval: 60_000,
      }}
    >
      <InventoryProvider>
        <WorkspaceGate>{children}</WorkspaceGate>
      </InventoryProvider>
    </SWRConfig>
  );
};
