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
      duration={3500}
      icons={{
        success: <CheckCircle2 size={16} className="text-(--pastel-sage-text)" />,
        error: <XCircle size={16} className="text-(--pastel-rose-text)" />,
        warning: <AlertTriangle size={16} className="text-(--pastel-ochre-text)" />,
        info: <Info size={16} className="text-(--pastel-slate-text)" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            'group font-sans rounded-lg border border-(--border-strong) bg-(--bg-surface) text-(--text-primary) shadow-[0_10px_30px_rgba(0,0,0,0.16)] text-xs',
          title: 'font-medium text-(--text-primary)',
          description: 'text-(--text-secondary)',
          closeButton:
            'border-(--border-hairline) bg-(--bg-subtle) text-(--text-secondary) hover:bg-(--bg-hover) hover:text-(--text-primary)',
          success: 'border-(--pastel-sage-bg)',
          error: 'border-(--pastel-rose-bg)',
          warning: 'border-(--pastel-ochre-bg)',
          info: 'border-(--pastel-slate-bg)',
        },
      }}
    />
  );
};
