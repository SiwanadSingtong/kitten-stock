import type { MovementType, PastelTone, ProductItem } from '@/types/inventory';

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

export function createId(prefix = 'ks'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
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

export const PASTEL_TONE_META: Record<PastelTone, { label: string; badgeClass: string; barVar: string }> = {
  sage: { label: 'เขียว Sage', badgeClass: 'ks-badge-positive', barVar: 'var(--bar-sage)' },
  slate: { label: 'ฟ้า Slate', badgeClass: 'ks-badge-info', barVar: 'var(--bar-slate)' },
  ochre: { label: 'เหลือง Ochre', badgeClass: 'ks-badge-warning', barVar: 'var(--bar-ochre)' },
  rose: { label: 'ชมพู Rose', badgeClass: 'ks-badge-danger', barVar: 'var(--bar-rose)' },
  neutral: { label: 'เทา Neutral', badgeClass: 'ks-badge-neutral', barVar: 'var(--bar-charcoal)' },
};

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
