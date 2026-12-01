import { LayoutGrid, List } from 'lucide-react';
import React from 'react';
import type { ViewMode } from '@/types/inventory';

interface ViewModeToggleProps {
  mode: ViewMode;
  onChange: (mode: ViewMode) => void;
}

export const ViewModeToggle: React.FC<ViewModeToggleProps> = ({ mode, onChange }) => {
  return (
    <div className="inline-flex items-center rounded-[6px] border border-(--border-hairline) bg-(--bg-subtle) p-0.5">
      <button
        type="button"
        onClick={() => onChange('table')}
        title="มุมมองตาราง"
        aria-label="มุมมองตาราง"
        className={`flex h-7 w-7 items-center justify-center rounded-[4px] transition-colors ${
          mode === 'table'
            ? 'bg-(--bg-surface) text-(--text-primary) shadow-xs'
            : 'text-(--text-muted) hover:text-(--text-primary)'
        }`}
      >
        <List size={15} />
      </button>
      <button
        type="button"
        onClick={() => onChange('grid')}
        title="มุมมองการ์ด"
        aria-label="มุมมองการ์ด"
        className={`flex h-7 w-7 items-center justify-center rounded-[4px] transition-colors ${
          mode === 'grid'
            ? 'bg-(--bg-surface) text-(--text-primary) shadow-xs'
            : 'text-(--text-muted) hover:text-(--text-primary)'
        }`}
      >
        <LayoutGrid size={15} />
      </button>
    </div>
  );
};
