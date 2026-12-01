'use client';

import { Check, Plus, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip } from './Tooltip';

const EMPTY_SENTINEL = '__ks_empty__';
const QUICK_ADD_SENTINEL = '__ks_quick_add__';

export interface QuickAddSelectOption {
  value: string;
  label: string;
}

interface QuickAddSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: QuickAddSelectOption[];
  placeholder: string;
  quickAddLabel?: string;
  quickAddPlaceholder?: string;
  canQuickAdd?: boolean;
  onQuickAdd?: (name: string) => string | undefined;
  className?: string;
}

export const QuickAddSelect: React.FC<QuickAddSelectProps> = ({
  value,
  onChange,
  options,
  placeholder,
  quickAddLabel = 'เพิ่มด่วน...',
  quickAddPlaceholder = 'กรอกชื่อแล้วกด Enter...',
  canQuickAdd = true,
  onQuickAdd,
  className = '',
}) => {
  const [adding, setAdding] = useState(false);
  const [draftName, setDraftName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (adding) {
      inputRef.current?.focus();
    }
  }, [adding]);

  const handleConfirmAdd = () => {
    const trimmed = draftName.trim();
    if (!trimmed || !onQuickAdd) return;
    const newId = onQuickAdd(trimmed);
    if (newId) {
      onChange(newId);
    }
    setDraftName('');
    setAdding(false);
  };

  if (adding) {
    return (
      <div className="flex items-center gap-1.5 animate-in fade-in-0 zoom-in-95 duration-150">
        <input
          ref={inputRef}
          type="text"
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleConfirmAdd();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setAdding(false);
              setDraftName('');
            }
          }}
          placeholder={quickAddPlaceholder}
          className="ks-input text-xs py-2"
        />
        <Tooltip content="บันทึกเพิ่มด่วน">
          <button
            type="button"
            onClick={handleConfirmAdd}
            disabled={!draftName.trim()}
            aria-label="บันทึกเพิ่มด่วน"
            className="ks-btn-primary h-9 w-9 shrink-0 inline-flex items-center justify-center disabled:opacity-40"
          >
            <Check size={14} />
          </button>
        </Tooltip>
        <Tooltip content="ยกเลิก">
          <button
            type="button"
            onClick={() => {
              setAdding(false);
              setDraftName('');
            }}
            aria-label="ยกเลิก"
            className="ks-btn-secondary h-9 w-9 shrink-0 inline-flex items-center justify-center"
          >
            <X size={14} />
          </button>
        </Tooltip>
      </div>
    );
  }

  return (
    <Select
      value={value || EMPTY_SENTINEL}
      onValueChange={(nextVal) => {
        if (nextVal === QUICK_ADD_SENTINEL) {
          setAdding(true);
          return;
        }
        onChange(nextVal === EMPTY_SENTINEL ? '' : nextVal);
      }}
    >
      <SelectTrigger className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={EMPTY_SENTINEL} className="text-[var(--text-muted)]">
          {placeholder}
        </SelectItem>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {opt.label}
          </SelectItem>
        ))}
        {canQuickAdd && onQuickAdd && (
          <>
            <SelectSeparator />
            <SelectItem
              value={QUICK_ADD_SENTINEL}
              className="font-semibold text-[var(--pastel-slate-text)] focus:text-[var(--pastel-slate-text)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <Plus size={12} />
                {quickAddLabel.replace(/^＋\s*/, '')}
              </span>
            </SelectItem>
          </>
        )}
      </SelectContent>
    </Select>
  );
};
