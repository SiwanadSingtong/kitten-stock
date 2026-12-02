import type { CSSProperties } from 'react';
import type { CategoryColor, MovementType, PastelTone, ProductItem } from '@/types/inventory';

export function formatCurrency(amount: number, currency = 'THB'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('th-TH', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `฿${safe.toLocaleString('th-TH')}`;
  }
}

export function formatCompactCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 1_000_000) {
    return `฿${(safe / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(safe) >= 1_000) {
    return `฿${(safe / 1_000).toFixed(1)}K`;
  }
  return `฿${safe.toLocaleString('th-TH')}`;
}

export function formatNumber(n: number): string {
  return (Number.isFinite(n) ? n : 0).toLocaleString('th-TH');
}

export function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function formatThaiDate(isoDate?: string | null): string {
  if (!isoDate) return '-';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const [y, m, d] = parts;
  const thaiYear = (y + 543) % 100;
  return `${d} ${THAI_MONTHS_SHORT[m - 1] || ''} ${String(thaiYear).padStart(2, '0')}`;
}

export function createId(_prefix = 'ks'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC4122 v4 fallback for environments without crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateSku(prefix = 'SKU'): string {
  const clean = prefix
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4) || 'SKU';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${clean}-${rand}`;
}

export type StockHealth = 'in_stock' | 'low_stock' | 'out_of_stock' | 'archived';

export function getProductStockHealth(product: Pick<ProductItem, 'stockQty' | 'minStock' | 'status'>): StockHealth {
  if (product.status === 'archived') return 'archived';
  if (product.stockQty <= 0) return 'out_of_stock';
  if (product.stockQty <= product.minStock) return 'low_stock';
  return 'in_stock';
}

export const STOCK_HEALTH_META: Record<StockHealth, { label: string; badgeClass: string }> = {
  in_stock: { label: 'พร้อมขาย', badgeClass: 'ks-badge-positive' },
  low_stock: { label: 'ใกล้หมด', badgeClass: 'ks-badge-warning' },
  out_of_stock: { label: 'สินค้าหมด', badgeClass: 'ks-badge-danger' },
  archived: { label: 'พักขาย', badgeClass: 'ks-badge-neutral' },
};

export const MOVEMENT_TYPE_META: Record<
  MovementType,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  IN: { label: 'รับเข้า (Stock IN)', shortLabel: 'รับเข้า', badgeClass: 'ks-badge-positive' },
  OUT: { label: 'เบิกออก (Stock OUT)', shortLabel: 'เบิกออก', badgeClass: 'ks-badge-danger' },
  ADJUST: { label: 'ปรับยอด (Adjust)', shortLabel: 'ปรับยอด', badgeClass: 'ks-badge-info' },
  TRANSFER: { label: 'โอนย้าย (Transfer)', shortLabel: 'โอนย้าย', badgeClass: 'ks-badge-warning' },
};

export const PASTEL_TONE_META: Record<
  PastelTone,
  { label: string; badgeClass: string; barVar: string; hex: string }
> = {
  sage: { label: 'เขียว Sage', badgeClass: 'ks-badge-positive', barVar: 'var(--bar-sage)', hex: '#3b7a40' },
  slate: { label: 'ฟ้า Slate', badgeClass: 'ks-badge-info', barVar: 'var(--bar-slate)', hex: '#2b6f9e' },
  ochre: { label: 'เหลือง Ochre', badgeClass: 'ks-badge-warning', barVar: 'var(--bar-ochre)', hex: '#b57c14' },
  rose: { label: 'ชมพู Rose', badgeClass: 'ks-badge-danger', barVar: 'var(--bar-rose)', hex: '#b83b39' },
  neutral: { label: 'เทา Neutral', badgeClass: 'ks-badge-neutral', barVar: 'var(--bar-charcoal)', hex: '#64748b' },
};

export const RANDOM_CATEGORY_COLORS: string[] = [
  '#3b7a40',
  '#2b6f9e',
  '#b57c14',
  '#b83b39',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#0d9488',
  '#ea580c',
  '#0284c7',
];

export function isPastelTone(color: string): color is PastelTone {
  return color in PASTEL_TONE_META;
}

export function resolveColorToHex(color: CategoryColor): string {
  if (isPastelTone(color)) return PASTEL_TONE_META[color].hex;
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color;
  return PASTEL_TONE_META.neutral.hex;
}

export function getCategoryBadgeProps(color: CategoryColor): {
  className: string;
  style?: CSSProperties;
} {
  if (isPastelTone(color)) {
    return { className: `ks-badge ${PASTEL_TONE_META[color].badgeClass}` };
  }
  const hex = resolveColorToHex(color);
  return {
    className: 'ks-badge',
    style: {
      backgroundColor: `color-mix(in srgb, ${hex} 18%, var(--bg-surface))`,
      color: `color-mix(in srgb, ${hex} 84%, var(--text-primary))`,
      border: `1px solid color-mix(in srgb, ${hex} 30%, transparent)`,
    },
  };
}

export function getCategoryBarColor(color: CategoryColor): string {
  if (isPastelTone(color)) return PASTEL_TONE_META[color].barVar;
  return resolveColorToHex(color);
}

export function getRandomCategoryColor(): string {
  return RANDOM_CATEGORY_COLORS[Math.floor(Math.random() * RANDOM_CATEGORY_COLORS.length)] || '#6366f1';
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
