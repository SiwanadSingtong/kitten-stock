'use client';

import { Pipette } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { getCategoryBadgeProps, PASTEL_TONE_META, resolveColorToHex } from '@/lib/format';
import type { CategoryColor, PastelTone } from '@/types/inventory';

interface ColorPickerProps {
  value: CategoryColor;
  onChange: (value: CategoryColor) => void;
  previewLabel?: string;
}

const CUSTOM_SWATCHES = [
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#10b981',
  '#14b8a6',
  '#64748b',
];

export const ColorPicker: React.FC<ColorPickerProps> = ({
  value,
  onChange,
  previewLabel = 'ตัวอย่างป้ายสี',
}) => {
  const currentHex = useMemo(() => resolveColorToHex(value), [value]);
  const [hexDraft, setHexDraft] = useState(currentHex);

  const handleSelect = (next: CategoryColor) => {
    onChange(next);
    setHexDraft(resolveColorToHex(next));
  };

  const badgeProps = getCategoryBadgeProps(value);

  return (
    <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
      {/* Live Preview */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">ตัวอย่างสีที่เลือก</span>
        <span className={badgeProps.className} style={badgeProps.style}>
          {previewLabel}
        </span>
      </div>

      {/* Built-in Semantic Pastel Presets */}
      <div className="space-y-1.5">
        <div className="text-[11px] text-[var(--text-muted)]">สีพื้นฐาน</div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(PASTEL_TONE_META) as PastelTone[]).map((tone) => (
            <button
              key={tone}
              type="button"
              onClick={() => handleSelect(tone)}
              className={`ks-badge ${PASTEL_TONE_META[tone].badgeClass} transition-all ${
                value === tone
                  ? 'ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--bg-subtle)]'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              {PASTEL_TONE_META[tone].label}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Swatches + react-colorful Popover */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[var(--text-muted)]">เฉดสีเพิ่มเติม</span>
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="ks-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px]"
              >
                <span
                  className="h-3 w-3 rounded-full border border-black/15"
                  style={{ backgroundColor: currentHex }}
                />
                <Pipette size={11} />
                ลากเลือกสีเอง
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 space-y-3">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                ปรับแต่งสีตามต้องการ
              </div>
              <div className="ks-colorful">
                <HexColorPicker
                  color={currentHex}
                  onChange={(hex) => {
                    setHexDraft(hex);
                    onChange(hex);
                  }}
                />
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="h-8 w-8 shrink-0 rounded-md border border-[var(--border-strong)]"
                  style={{ backgroundColor: currentHex }}
                />
                <input
                  type="text"
                  value={hexDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setHexDraft(raw);
                    const normalized = raw.startsWith('#') ? raw : `#${raw}`;
                    if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
                      onChange(normalized.toLowerCase());
                    }
                  }}
                  placeholder="#6366f1"
                  maxLength={7}
                  className="ks-input font-mono-num text-xs py-1.5"
                />
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CUSTOM_SWATCHES.map((hex) => {
            const selected =
              currentHex.toLowerCase() === hex.toLowerCase() && !(value in PASTEL_TONE_META);
            return (
              <button
                key={hex}
                type="button"
                onClick={() => handleSelect(hex)}
                aria-label={`เลือกสี ${hex}`}
                style={{ backgroundColor: hex }}
                className={`h-6 w-6 rounded-full border border-black/15 transition-transform hover:scale-110 ${
                  selected
                    ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-subtle)] scale-105'
                    : ''
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};
