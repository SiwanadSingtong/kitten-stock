'use client';

import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import React from 'react';
import { Toaster } from 'sonner';
import { useInventory } from '@/context/InventoryContext';

export const Toast: React.FC = () => {
  const { theme } = useInventory();

  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      closeButton
      duration={3600}
      gap={10}
      offset={{ bottom: 20, right: 20 }}
      mobileOffset={{ bottom: 80, right: 16, left: 16 }}
      icons={{
        success: (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-(--pastel-sage-bg) text-(--pastel-sage-text)">
            <CheckCircle2 size={15} />
          </span>
        ),
        error: (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-(--pastel-rose-bg) text-(--pastel-rose-text)">
            <XCircle size={15} />
          </span>
        ),
        warning: (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-(--pastel-ochre-bg) text-(--pastel-ochre-text)">
            <AlertTriangle size={15} />
          </span>
        ),
        info: (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-(--pastel-slate-bg) text-(--pastel-slate-text)">
            <Info size={15} />
          </span>
        ),
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'group relative flex w-full items-center gap-3 rounded-xl border border-(--border-strong) bg-(--bg-surface) px-3.5 py-3 pr-9 text-xs text-(--text-primary) shadow-[0_12px_32px_rgba(0,0,0,0.14)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.45)] transition-all',
          content: 'flex-1 min-w-0',
          title: 'font-medium leading-snug text-(--text-primary)',
          description: 'mt-0.5 text-[11px] leading-snug text-(--text-secondary)',
          icon: 'flex shrink-0 items-center justify-center',
          closeButton:
            'absolute right-2.5 top-2.5 inline-flex h-5 w-5 items-center justify-center rounded-md border border-(--border-hairline) bg-(--bg-subtle) text-(--text-muted) opacity-75 transition-colors hover:bg-(--bg-hover) hover:text-(--text-primary) hover:opacity-100',
          success: 'border-(--pastel-sage-bg)',
          error: 'border-(--pastel-rose-bg)',
          warning: 'border-(--pastel-ochre-bg)',
          info: 'border-(--pastel-slate-bg)',
        },
      }}
    />
  );
};
