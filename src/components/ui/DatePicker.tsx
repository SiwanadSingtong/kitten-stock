'use client';

import { format, isValid, parse } from 'date-fns';
import { th } from 'date-fns/locale';
import { Calendar, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { formatThaiDate } from '@/lib/format';

const PARSE_REFERENCE_DATE = new Date(2000, 0, 1);

interface DatePickerProps {
  value?: string; // YYYY-MM-DD
  onChange: (isoDate: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  className?: string;
  hasError?: boolean;
  ariaLabel?: string;
}

export const DatePicker: React.FC<DatePickerProps> = ({
  value = '',
  onChange,
  placeholder = 'เลือกวันที่',
  allowClear = false,
  className = '',
  hasError = false,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selectedDate = React.useMemo(() => {
    if (!value) return undefined;
    const parsed = parse(value, 'yyyy-MM-dd', PARSE_REFERENCE_DATE);
    return isValid(parsed) ? parsed : undefined;
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleSelect = (date: Date | undefined) => {
    if (!date) return;
    onChange(format(date, 'yyyy-MM-dd'));
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div
        className={`flex items-center justify-between gap-2 rounded-[6px] border bg-[var(--bg-subtle)] px-3 py-2 text-xs sm:text-sm transition-colors ${
          open
            ? 'border-[var(--text-primary)] bg-[var(--bg-surface)]'
            : hasError
            ? 'border-[var(--pastel-rose-text)]'
            : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={ariaLabel || placeholder}
          aria-expanded={open}
          className="flex flex-1 items-center gap-2 text-left min-w-0"
        >
          <Calendar size={14} className="shrink-0 text-[var(--text-muted)]" />
          <span
            className={`truncate font-mono-num ${
              value ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
            }`}
          >
            {value ? formatThaiDate(value) : placeholder}
          </span>
        </button>

        {allowClear && value && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            aria-label="ล้างวันที่"
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 shrink-0"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 z-50 mt-1.5 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.16)] animate-ks-enter">
          <DayPicker
            mode="single"
            selected={selectedDate}
            onSelect={handleSelect}
            defaultMonth={selectedDate}
            locale={th}
            className="ks-rdp"
            showOutsideDays
          />
          <div className="mt-2.5 pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={() => {
                onChange(format(new Date(), 'yyyy-MM-dd'));
                setOpen(false);
              }}
              className="ks-badge ks-badge-neutral cursor-pointer hover:opacity-85 transition-opacity"
            >
              เลือกวันนี้
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="ks-btn-ghost px-2 py-0.5 text-[11px]"
            >
              ปิด
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
