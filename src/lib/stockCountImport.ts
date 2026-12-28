import {
  cellToCleanString,
  columnIndexToLetter,
  parseCountedStock,
} from '@/lib/productExcel';
import type { ProductItem, ProductWarehouseStock } from '@/types/inventory';

export type StockCountImportSource = 'excel' | 'clipboard';

export interface StockCountExcelPreset {
  id: string;
  label: string;
  description: string;
  skuHeaders: string[];
  qtyHeaders: string[];
  preferredSheetName?: string;
}

/**
 * Extensible preset registry for Stock Count Excel files.
 * Add custom presets here once the user's exact Excel column layout is finalized.
 */
export const STOCK_COUNT_EXCEL_PRESETS: readonly StockCountExcelPreset[] = [
  {
    id: 'default',
    label: 'มาตรฐาน (ตรวจจับอัตโนมัติ)',
    description: 'ตรวจจับคอลัมน์รหัสสินค้า (SKU) และยอดนับจริงอัตโนมัติ หรือเลือกคอลัมน์เองได้',
    skuHeaders: ['รหัสสินค้า', 'sku', 'code', 'product_code'],
    qtyHeaders: [
      'ยอดนับจริง',
      'สต็อกนับใหม่',
      'ยอดนับใหม่',
      'จำนวนนับจริง',
      'จำนวนนับใหม่',
      'สต็อกล่าสุด',
      'จำนวนคงเหลือ',
      'คงเหลือ',
      'จำนวน',
      'counted',
      'count',
      'qty',
      'stock',
    ],
  },
];

export interface StockCountClipboardFormatSpec {
  title: string;
  description: string;
  rules: string[];
  example: string;
}

/**
 * Single source of truth for accepted clipboard format shown in the UI
 * and validated by `parseStockCountClipboard`.
 */
export const STOCK_COUNT_CLIPBOARD_FORMAT: StockCountClipboardFormatSpec = {
  title: 'รูปแบบข้อมูลที่รองรับ: รหัสสินค้า [Tab หรือ ,] ยอดนับจริง',
  description: 'คัดลอก 2 คอลัมน์ตรงจาก Excel / Google Sheets หรือพิมพ์ 1 บรรทัดต่อ 1 รายการ',
  rules: [
    'คั่นด้วย Tab (จากการคัดลอกใน Excel), คอมมา (,), เซมิโคลอน (;) หรือขีดตั้ง (|)',
    'ยอดนับจริงต้องเป็นตัวเลขจำนวนเต็มตั้งแต่ 0 ขึ้นไป (ไม่รับค่าติดลบหรือข้อความ)',
    'มีแถวหัวตารางด้านบนได้ ระบบจะข้ามให้อัตโนมัติ',
    'หากมีรหัสสินค้าซ้ำหลายบรรทัด จะใช้ค่าจากบรรทัดล่าสุด',
  ],
  example: 'P-823\t10\nP-1228\t25\nP-1224\t0',
};

const CLIPBOARD_SKU_HEADER_HINTS = new Set(['รหัสสินค้า', 'sku', 'code', 'รหัส']);
const CLIPBOARD_QTY_HEADER_HINTS = new Set([
  'ยอดนับจริง',
  'ยอดนับ',
  'สต็อกนับใหม่',
  'จำนวนนับจริง',
  'จำนวนนับใหม่',
  'จำนวน',
  'คงเหลือ',
  'qty',
  'count',
  'counted',
  'stock',
]);

export interface StockCountRawEntry {
  lineNumber: number;
  sku: string;
  countedQty: number;
}

export interface StockCountMatchedLine {
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  systemQty: number;
  countedQty: number;
  variance: number;
  lineNumbers: number[];
  outsideFilter: boolean;
}

export interface StockCountUnmatchedItem {
  lineNumber: number;
  sku: string;
  countedQty: number;
  reason: string;
}

export interface StockCountParseError {
  lineNumber: number;
  rawLine: string;
  message: string;
}

export interface StockCountImportSummary {
  totalParsedLines: number;
  matchedCount: number;
  changedCount: number;
  outsideFilterCount: number;
  unmatchedCount: number;
  duplicateCount: number;
  errorCount: number;
}

export type StockCountImportResult =
  | {
      ok: false;
      source: StockCountImportSource;
      errorCode: 'EMPTY_INPUT' | 'INVALID_FORMAT';
      error: string;
      errors: StockCountParseError[];
    }
  | {
      ok: true;
      source: StockCountImportSource;
      matched: StockCountMatchedLine[];
      unmatched: StockCountUnmatchedItem[];
      errors: StockCountParseError[];
      summary: StockCountImportSummary;
    };

export interface StockCountMatchContext {
  products: ProductItem[];
  warehouseStocks: ProductWarehouseStock[];
  selectedWarehouseId: string; // 'all' or warehouse UUID
  selectedSupplierId?: string; // 'all', '__none', or supplier UUID
}

export interface StockCountExcelHeaderOption {
  index: number;
  colLetter: string;
  label: string;
}

export interface StockCountExcelInspection {
  headerRowIndex: number;
  headers: StockCountExcelHeaderOption[];
  defaultSkuColIndex: number | null;
  defaultQtyColIndex: number | null;
}

export interface StockCountParsedSheet {
  name: string;
  rows: unknown[][];
}

// ---------------------------------------------------------------------------
// Shared Matcher (used by both Excel & Clipboard sources)
// ---------------------------------------------------------------------------

function resolveSystemQty(
  product: ProductItem,
  warehouseId: string,
  warehouseStocks: ProductWarehouseStock[]
): number {
  if (!warehouseId || warehouseId === 'all') {
    return product.stockQty;
  }
  const prodRows = warehouseStocks.filter((ws) => ws.productId === product.id);
  const direct = prodRows.find((ws) => ws.warehouseId === warehouseId);
  if (direct) return direct.stockQty;
  if (prodRows.length === 0 && product.warehouseId === warehouseId) {
    return product.stockQty;
  }
  return 0;
}

function isProductInActiveFilter(
  product: ProductItem,
  warehouseId: string,
  supplierId: string,
  warehouseStocks: ProductWarehouseStock[]
): boolean {
  if (warehouseId && warehouseId !== 'all') {
    const hasRow = warehouseStocks.some(
      (ws) => ws.productId === product.id && ws.warehouseId === warehouseId
    );
    if (!hasRow && product.warehouseId !== warehouseId) return false;
  }
  if (supplierId === '__none' && product.supplierId) return false;
  if (supplierId && supplierId !== 'all' && supplierId !== '__none') {
    if (product.supplierId !== supplierId) return false;
  }
  return true;
}

export function matchStockCountEntries(
  entries: StockCountRawEntry[],
  errors: StockCountParseError[],
  source: StockCountImportSource,
  context: StockCountMatchContext
): StockCountImportResult {
  const deduped = new Map<string, { sku: string; countedQty: number; lineNumbers: number[] }>();
  let duplicateCount = 0;

  for (const entry of entries) {
    const skuKey = entry.sku.trim().toUpperCase();
    if (!skuKey) continue;
    const prev = deduped.get(skuKey);
    if (prev) {
      duplicateCount++;
      prev.countedQty = entry.countedQty;
      prev.lineNumbers.push(entry.lineNumber);
    } else {
      deduped.set(skuKey, {
        sku: skuKey,
        countedQty: entry.countedQty,
        lineNumbers: [entry.lineNumber],
      });
    }
  }

  const productBySku = new Map<string, ProductItem>();
  for (const prod of context.products) {
    productBySku.set(prod.sku.trim().toUpperCase(), prod);
  }

  const matched: StockCountMatchedLine[] = [];
  const unmatched: StockCountUnmatchedItem[] = [];
  const supplierFilter = context.selectedSupplierId || 'all';

  for (const item of deduped.values()) {
    const prod = productBySku.get(item.sku);
    if (!prod) {
      unmatched.push({
        lineNumber: item.lineNumbers[0],
        sku: item.sku,
        countedQty: item.countedQty,
        reason: 'ไม่พบรหัสสินค้านี้ในคลัง',
      });
      continue;
    }
    if (prod.status === 'archived') {
      unmatched.push({
        lineNumber: item.lineNumbers[0],
        sku: item.sku,
        countedQty: item.countedQty,
        reason: 'สินค้าถูกพักขาย (Archived)',
      });
      continue;
    }

    const systemQty = resolveSystemQty(
      prod,
      context.selectedWarehouseId,
      context.warehouseStocks
    );
    const outsideFilter = !isProductInActiveFilter(
      prod,
      context.selectedWarehouseId,
      supplierFilter,
      context.warehouseStocks
    );

    matched.push({
      productId: prod.id,
      sku: prod.sku,
      productName: prod.name,
      unit: prod.unit,
      systemQty,
      countedQty: item.countedQty,
      variance: item.countedQty - systemQty,
      lineNumbers: item.lineNumbers,
      outsideFilter,
    });
  }

  const changedCount = matched.filter((m) => m.variance !== 0).length;
  const outsideFilterCount = matched.filter((m) => m.outsideFilter).length;

  return {
    ok: true,
    source,
    matched,
    unmatched,
    errors,
    summary: {
      totalParsedLines: entries.length,
      matchedCount: matched.length,
      changedCount,
      outsideFilterCount,
      unmatchedCount: unmatched.length,
      duplicateCount,
      errorCount: errors.length,
    },
  };
}

// ---------------------------------------------------------------------------
// Clipboard Adapter
// ---------------------------------------------------------------------------

function splitClipboardLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((s) => s.trim());
  if (line.includes('|')) return line.split('|').map((s) => s.trim());
  if (line.includes(';')) return line.split(';').map((s) => s.trim());
  if (line.includes(',')) return line.split(',').map((s) => s.trim());
  return line.split(/\s{2,}/).map((s) => s.trim());
}

function isLikelyClipboardHeader(parts: string[]): boolean {
  if (parts.length < 2) return false;
  const first = parts[0].toLowerCase().trim();
  const second = parts[1].toLowerCase().trim();
  return CLIPBOARD_SKU_HEADER_HINTS.has(first) || CLIPBOARD_QTY_HEADER_HINTS.has(second);
}

export function parseStockCountClipboard(
  rawText: string,
  context: StockCountMatchContext
): StockCountImportResult {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return {
      ok: false,
      source: 'clipboard',
      errorCode: 'EMPTY_INPUT',
      error: 'ไม่พบข้อมูลที่คัดลอก กรุณาคัดลอกข้อมูลตามรูปแบบที่กำหนดก่อน',
      errors: [],
    };
  }

  const rawLines = trimmed.split(/\r?\n/);
  const entries: StockCountRawEntry[] = [];
  const errors: StockCountParseError[] = [];
  let checkedHeader = false;

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i].trim();
    const lineNumber = i + 1;
    if (!rawLine) continue;

    const parts = splitClipboardLine(rawLine);
    if (!checkedHeader) {
      checkedHeader = true;
      if (isLikelyClipboardHeader(parts)) {
        continue;
      }
    }

    if (parts.length < 2) {
      errors.push({
        lineNumber,
        rawLine: rawLine.slice(0, 60),
        message: 'ไม่พบตัวคั่นระหว่างรหัสสินค้าและยอดนับจริง (ต้องมีอย่างน้อย 2 คอลัมน์)',
      });
      continue;
    }

    const sku = cellToCleanString(parts[0]).toUpperCase();
    const parsedQty = parseCountedStock(parts[1]);

    if (!sku) {
      errors.push({
        lineNumber,
        rawLine: rawLine.slice(0, 60),
        message: 'ไม่พบรหัสสินค้า (SKU)',
      });
      continue;
    }

    if (!parsedQty.present) {
      errors.push({
        lineNumber,
        rawLine: rawLine.slice(0, 60),
        message: 'ไม่พบจำนวนยอดนับจริง',
      });
      continue;
    }

    if (parsedQty.error || parsedQty.value === undefined) {
      errors.push({
        lineNumber,
        rawLine: rawLine.slice(0, 60),
        message: parsedQty.error || 'จำนวนยอดนับจริงไม่ถูกต้อง',
      });
      continue;
    }

    entries.push({
      lineNumber,
      sku,
      countedQty: parsedQty.value,
    });
  }

  if (entries.length === 0) {
    return {
      ok: false,
      source: 'clipboard',
      errorCode: 'INVALID_FORMAT',
      error:
        'รูปแบบข้อมูลไม่ถูกต้อง กรุณาคัดลอกเป็น "รหัสสินค้า [Tab หรือ ,] ยอดนับจริง" (1 บรรทัดต่อ 1 รายการ)',
      errors,
    };
  }

  return matchStockCountEntries(entries, errors, 'clipboard', context);
}

// ---------------------------------------------------------------------------
// Excel Adapter (extensible via STOCK_COUNT_EXCEL_PRESETS)
// ---------------------------------------------------------------------------

export function inspectStockCountExcelSheet(
  rawRows: unknown[][],
  preset: StockCountExcelPreset = STOCK_COUNT_EXCEL_PRESETS[0]
): StockCountExcelInspection | null {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return null;

  const maxScan = Math.min(5, rawRows.length);
  let headerRowIndex = 0;
  for (let r = 0; r < maxScan; r++) {
    const row = rawRows[r];
    if (!Array.isArray(row)) continue;
    const nonEmptyCount = row.filter((c) => cellToCleanString(c).length > 0).length;
    if (nonEmptyCount >= 2) {
      headerRowIndex = r;
      break;
    }
  }

  const headerRow = Array.isArray(rawRows[headerRowIndex]) ? rawRows[headerRowIndex] : [];
  const headers: StockCountExcelHeaderOption[] = [];
  for (let c = 0; c < headerRow.length; c++) {
    const label = cellToCleanString(headerRow[c]);
    if (!label) continue;
    headers.push({
      index: c,
      colLetter: columnIndexToLetter(c),
      label,
    });
  }

  if (headers.length === 0) return null;

  let defaultSkuColIndex: number | null = null;
  for (const alias of preset.skuHeaders) {
    const found = headers.find((h) => h.label.toLowerCase() === alias.toLowerCase());
    if (found) {
      defaultSkuColIndex = found.index;
      break;
    }
  }

  let defaultQtyColIndex: number | null = null;
  for (const alias of preset.qtyHeaders) {
    const found = headers.find((h) => h.label.toLowerCase() === alias.toLowerCase());
    if (found) {
      defaultQtyColIndex = found.index;
      break;
    }
  }

  return {
    headerRowIndex,
    headers,
    defaultSkuColIndex,
    defaultQtyColIndex,
  };
}

export function parseStockCountExcelRows(
  rawRows: unknown[][],
  mapping: {
    headerRowIndex: number;
    skuColIndex: number;
    qtyColIndex: number;
  },
  context: StockCountMatchContext
): StockCountImportResult {
  if (!Array.isArray(rawRows) || rawRows.length <= mapping.headerRowIndex + 1) {
    return {
      ok: false,
      source: 'excel',
      errorCode: 'EMPTY_INPUT',
      error: 'ไม่พบแถวข้อมูลในชีต Excel ที่เลือก',
      errors: [],
    };
  }

  const entries: StockCountRawEntry[] = [];
  const errors: StockCountParseError[] = [];

  for (let r = mapping.headerRowIndex + 1; r < rawRows.length; r++) {
    const row = Array.isArray(rawRows[r]) ? rawRows[r] : [];
    const lineNumber = r + 1;
    const rawSku = cellToCleanString(row[mapping.skuColIndex]).toUpperCase();
    const rawQtyCell = row[mapping.qtyColIndex];
    const parsedQty = parseCountedStock(rawQtyCell);

    if (!rawSku && !parsedQty.present) {
      continue;
    }
    if (!rawSku) {
      errors.push({
        lineNumber,
        rawLine: `แถว ${lineNumber}`,
        message: 'ไม่พบรหัสสินค้า (SKU)',
      });
      continue;
    }
    if (!parsedQty.present) {
      errors.push({
        lineNumber,
        rawLine: rawSku,
        message: 'ไม่พบค่ายอดนับจริงในคอลัมน์ที่เลือก',
      });
      continue;
    }
    if (parsedQty.error || parsedQty.value === undefined) {
      errors.push({
        lineNumber,
        rawLine: rawSku,
        message: parsedQty.error || 'จำนวนยอดนับจริงไม่ถูกต้อง',
      });
      continue;
    }

    entries.push({
      lineNumber,
      sku: rawSku,
      countedQty: parsedQty.value,
    });
  }

  if (entries.length === 0) {
    return {
      ok: false,
      source: 'excel',
      errorCode: 'INVALID_FORMAT',
      error: 'ไม่พบข้อมูลรหัสสินค้าและยอดนับจริงที่ถูกต้องตามคอลัมน์ที่เลือก',
      errors,
    };
  }

  return matchStockCountEntries(entries, errors, 'excel', context);
}

export async function readStockCountExcelWorkbook(
  file: File
): Promise<{ sheets: StockCountParsedSheet[] }> {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  const rawSheets = await readXlsxFile(file);
  return {
    sheets: rawSheets.map((s) => ({
      name: s.sheet,
      rows: s.data as unknown[][],
    })),
  };
}
