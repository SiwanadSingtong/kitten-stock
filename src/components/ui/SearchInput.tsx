import { Loader2, Search, X } from 'lucide-react';
import React from 'react';

interface SearchInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  isLoading?: boolean;
  className?: string;
  ariaLabel?: string;
}

export const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChange,
  placeholder = 'ค้นหา...',
  isLoading = false,
  className = '',
  ariaLabel,
}) => {
  return (
    <div
      className={`group flex items-center gap-2.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 transition-colors focus-within:border-[var(--text-primary)] focus-within:bg-[var(--bg-surface)] ${className}`}
    >
      <Search
        size={15}
        className="shrink-0 text-[var(--text-muted)] transition-colors group-focus-within:text-[var(--text-primary)]"
        aria-hidden="true"
      />

      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        enterKeyHint="search"
        className="w-full min-w-0 bg-transparent text-[15px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none [&::-webkit-search-cancel-button]:hidden"
      />

      {isLoading && (
        <Loader2
          size={15}
          className="shrink-0 animate-spin text-[var(--text-muted)]"
          aria-label="กำลังค้นหา"
        />
      )}

      {value.length > 0 && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="ล้างคำค้นหา"
          className="ks-btn-ghost -mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
};
