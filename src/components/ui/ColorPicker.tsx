'use client';

import { Pipette } from 'lucide-react';
import React, { useCallback, useMemo, useRef, useState } from 'react';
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

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export const ColorPicker: React.FC<ColorPickerProps> = ({
  value,
  onChange,
  previewLabel = 'ตัวอย่างป้ายสี',
}) => {
  const currentHex = useMemo(() => resolveColorToHex(value), [value]);
  const [hsv, setHsv] = useState(() => hexToHsv(currentHex));
  const [hexDraft, setHexDraft] = useState(currentHex);
  const [showCustom, setShowCustom] = useState(() => !((value as string) in PASTEL_TONE_META));

  const areaRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);

  const syncFromExternal = useCallback(
    (nextColor: CategoryColor) => {
      onChange(nextColor);
      const hex = resolveColorToHex(nextColor);
      setHsv(hexToHsv(hex));
      setHexDraft(hex);
    },
    [onChange]
  );

  const updateSvFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const rect = areaRef.current?.getBoundingClientRect();
      if (!rect) return;
      const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
      const next = { h: hsv.h, s, v };
      setHsv(next);
      const hex = hsvToHex(next.h, next.s, next.v);
      setHexDraft(hex);
      onChange(hex);
    },
    [hsv.h, onChange]
  );

  const updateHueFromPointer = useCallback(
    (clientX: number) => {
      const rect = hueRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const h = Math.round(ratio * 359);
      const next = { h, s: hsv.s, v: hsv.v };
      setHsv(next);
      const hex = hsvToHex(next.h, next.s, next.v);
      setHexDraft(hex);
      onChange(hex);
    },
    [hsv.s, hsv.v, onChange]
  );

  const badgeProps = getCategoryBadgeProps(value);

  return (
    <div className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3">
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
              onClick={() => syncFromExternal(tone)}
              className={`ks-badge ${PASTEL_TONE_META[tone].badgeClass} transition-all ${
                value === tone ? 'ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--bg-subtle)]' : 'opacity-80 hover:opacity-100'
              }`}
            >
              {PASTEL_TONE_META[tone].label}
            </button>
          ))}
        </div>
      </div>

      {/* Curated Quick Hex Swatches + Toggle Custom Picker */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[var(--text-muted)]">เฉดสีเพิ่มเติม</span>
          <button
            type="button"
            onClick={() => setShowCustom((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            <Pipette size={12} />
            {showCustom ? 'ซ่อนแถบลากสี' : 'ลากเลือกสีเอง'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CUSTOM_SWATCHES.map((hex) => {
            const selected = currentHex.toLowerCase() === hex.toLowerCase() && !(value in PASTEL_TONE_META);
            return (
              <button
                key={hex}
                type="button"
                onClick={() => syncFromExternal(hex)}
                aria-label={`เลือกสี ${hex}`}
                style={{ backgroundColor: hex }}
                className={`h-6 w-6 rounded-full border border-black/15 transition-transform hover:scale-110 ${
                  selected ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-subtle)] scale-105' : ''
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Draggable 2D Saturation/Value Canvas + Hue Slider + Hex Input */}
      {showCustom && (
        <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
          {/* 2D Color Canvas */}
          <div
            ref={areaRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              updateSvFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return;
              updateSvFromPointer(e.clientX, e.clientY);
            }}
            style={{
              backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
              backgroundImage:
                'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, transparent)',
            }}
            className="relative h-32 w-full cursor-crosshair rounded-md border border-[var(--border-strong)] touch-none select-none"
          >
            <div
              style={{
                left: `${hsv.s * 100}%`,
                top: `${(1 - hsv.v) * 100}%`,
                backgroundColor: currentHex,
              }}
              className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
            />
          </div>

          {/* Hue Slider */}
          <div
            ref={hueRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              updateHueFromPointer(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return;
              updateHueFromPointer(e.clientX);
            }}
            style={{
              background:
                'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
            className="relative h-3.5 w-full cursor-ew-resize rounded-full border border-[var(--border-strong)] touch-none select-none"
          >
            <div
              style={{
                left: `${(hsv.h / 359) * 100}%`,
              }}
              className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[var(--bg-surface)] shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
            />
          </div>

          {/* Hex Code Input */}
          <div className="flex items-center gap-2">
            <span
              className="h-7 w-7 shrink-0 rounded-md border border-[var(--border-strong)]"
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
                  setHsv(hexToHsv(normalized));
                  onChange(normalized.toLowerCase());
                }
              }}
              placeholder="#6366f1"
              maxLength={7}
              className="ks-input font-mono-num text-xs py-1.5"
            />
          </div>
        </div>
      )}
    </div>
  );
};
