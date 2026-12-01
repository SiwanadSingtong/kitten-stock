'use client';

import { CheckCircle2 } from 'lucide-react';
import React from 'react';
import { useInventory } from '@/context/InventoryContext';

export const Toast: React.FC = () => {
  const { toastMessage } = useInventory();
  if (!toastMessage) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 max-w-sm rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.16)] flex items-center gap-2.5 text-xs font-medium text-[var(--text-primary)] animate-ks-enter"
    >
      <CheckCircle2 size={15} className="shrink-0 text-[var(--pastel-sage-text)]" />
      <span>{toastMessage}</span>
    </div>
  );
};
