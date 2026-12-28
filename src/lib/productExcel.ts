import { getTodayDateString } from '@/lib/format';
import type {
  ProductItem,
  ProductWarehouseStock,
  SupplierItem,
  WarehouseLocation,
} from '@/types/inventory';

export const PRODUCT_EXCEL_DEFAULT_SHEET = 'รวมเช็คตามบริษัท';

/**
 * Exact column names and ordering matching the user's reference Excel workbook (Cols A-H).
 */
export const PRODUCT_EXCEL_HEADERS = [
  'ปรับรอบ3',
  '',
  'รหัสสินค้า',
  'ชื่อสินค้า(เต็ม)',
  'หน่วยฐาน',
  'บรรจุ',
  'สถานที่เก็บ',
  'บริษัทจำหน่าย',
] as const;

/**
 * Extended export & template headers (Cols A-H exact + I-K stock count & location).
 */
export const PRODUCT_EXCEL_EXPORT_HEADERS = [
  ...PRODUCT_EXCEL_HEADERS,
  'จุดจัดเก็บ',
  'สต็อกเดิม',
  'สต็อกนับใหม่',
] as const;

const PRODUCT_EXCEL_COLUMN_WIDTHS = [14, 8, 16, 44, 12, 22, 22, 38, 18, 13, 15];

const EXCEL_ERROR_TOKENS = new Set([
  '#N/A',
  '#REF!',
  '#VALUE!',
  '#NAME?',
  '#DIV/0!',
  '#NUM!',
  '#NULL!',
]);

const SKU_HEADER_ALIASES = new Set(['รหัสสินค้า', 'sku']);
const NAME_HEADER_ALIASES = new Set(['ชื่อสินค้า(เต็ม)', 'ชื่อสินค้า']);
const UNIT_HEADER_ALIASES = new Set(['หน่วยฐาน', 'หน่วยนับ', 'หน่วย']);
const PACK_HEADER_ALIASES = new Set(['บรรจุ']);
const BIN_HEADER_ALIASES = new Set(['สถานที่เก็บ', 'ช่องวาง', 'ตำแหน่งเก็บ']);
const SUPPLIER_HEADER_ALIASES = new Set(['บริษัทจำหน่าย', 'ซัพพลายเออร์']);

const STOCK_HEADER_ALIASES = [
  'สต็อกนับใหม่',
  'ยอดนับใหม่',
  'สต็อกล่าสุด',
  'จำนวนนับใหม่',
  'จำนวนคงเหลือ',
  'คงเหลือ',
  'จำนวน',
  'สต็อก',
  'stock',
  'qty',
  'counted',
  'count',
];

// Note: deliberately excludes "สถานที่เก็บ" (mapped to binLocation / shelf)
const WAREHOUSE_HEADER_ALIASES = [
  'จุดจัดเก็บ',
  'คลังย่อย',
  'โซนสต็อก',
  'ประเภทสต็อก',
  'คลัง',
  'warehouse',
  'zone',
];

const PACK_SIZE_LINE_RE = /^บรรจุ\s*:\s*(.+)$/i;
const SUPPLIER_CODE_PREFIX_RE = /^[A-Za-z0-9-]+:\s*/;

export const MAX_SKU_LENGTH = 60;
export const MAX_NAME_LENGTH = 255;
export const MAX_UNIT_LENGTH = 40;
export const MAX_BIN_LENGTH = 150;
export const MAX_NOTES_LENGTH = 1000;

export interface ProductExcelNewSupplier {
  tempKey: string;
  name: string;
}

export interface ProductExcelNewWarehouse {
  tempKey: string;
  name: string;
  code: string;
}

export interface ProductExcelHeaderOption {
  index: number;
  colLetter: string;
  label: string;
}

export interface ProductExcelSheetInspection {
  headerRowIndex: number;
  headers: ProductExcelHeaderOption[];
  defaultStockColIndex: number | null;
  defaultWarehouseColIndex: number | null;
}

export interface ProductExcelStockPreview {
  warehouseKey: string;
  warehouseLabel: string;
  warehouseId?: string;
  warehouseTempKey?: string;
  isNewWarehouse: boolean;
  binLocation?: string;
  previousQty?: number;
  newQty: number;
  delta?: number;
  sourceRows: number[];
}

export interface ProductExcelRowError {
  rowNumber: number;
  sku: string;
  name: string;
  message: string;
}

export type ProductExcelAction = 'create' | 'update' | 'unchanged';

export interface ProductExcelPreviewItem {
  action: ProductExcelAction;
  rowNumber: number;
  sourceRows: number[];
  sku: string;
  name: string;
  unit: string;
  packSize: string;
  binLocation: string;
  supplierName: string;
  supplierId?: string;
  supplierTempKey?: string;
  isNewSupplier: boolean;
  warehouseName?: string;
  warehouseId?: string;
  warehouseTempKey?: string;
  isNewWarehouse?: boolean;
  changedFields: string[];
  existingProductId?: string;
  stockUpdates: ProductExcelStockPreview[];
  createPayload?: Omit<ProductItem, 'id' | 'inventoryId' | 'updatedAt'>;
  updatePatch?: Partial<
    Pick<ProductItem, 'name' | 'unit' | 'binLocation' | 'supplierId' | 'warehouseId' | 'notes'>
  >;
}

export interface ProductExcelSummary {
  totalDataRows: number;
  uniqueSkuCount: number;
  createCount: number;
  updateCount: number;
  unchangedCount: number;
  stockUpdateCount: number;
  duplicateMergedCount: number;
  skippedBlankCount: number;
  errorCount: number;
  newSuppliersCount: number;
  newWarehousesCount: number;
  missingWarehousesCount: number;
}

export type ProductExcelParseResult =
  | {
      ok: false;
      error: string;
    }
  | {
      ok: true;
      items: ProductExcelPreviewItem[];
      newSuppliers: ProductExcelNewSupplier[];
      newWarehouses: ProductExcelNewWarehouse[];
      /** All unique locations referenced in the Excel location column that do not exist yet. */
      missingWarehouses: ProductExcelNewWarehouse[];
      errors: ProductExcelRowError[];
      summary: ProductExcelSummary;
    };

export interface ProductExcelParseContext {
  existingProducts: ProductItem[];
  existingSuppliers: SupplierItem[];
  existingWarehouses?: WarehouseLocation[];
  existingWarehouseStocks?: ProductWarehouseStock[];
  defaultWarehouseId?: string;
  targetWarehouseId?: string;
  stockColIndex?: number | null;
  warehouseColIndex?: number | null;
  autoCreateSuppliers: boolean;
  autoCreateWarehouses?: boolean;
}

export interface ProductExcelParsedSheet {
  name: string;
  rows: unknown[][];
}

// ---------------------------------------------------------------------------
// Column Letter helper
// ---------------------------------------------------------------------------

export function columnIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Notes <-> Pack Size (บรรจุ) helpers
// ---------------------------------------------------------------------------

export function extractPackSizeFromNotes(notes?: string): string {
  if (!notes) return '';
  const lines = notes.split(/\r?\n/);
  for (const line of lines) {
    const match = line.trim().match(PACK_SIZE_LINE_RE);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return '';
}

export function mergePackSizeIntoNotes(
  existingNotes: string | undefined,
  packSize: string | undefined
): string | undefined {
  const cleanPack = packSize?.trim() || '';
  if (!cleanPack) return existingNotes;

  const packLine = `บรรจุ: ${cleanPack}`;
  if (!existingNotes || !existingNotes.trim()) {
    return packLine;
  }

  const lines = existingNotes.split(/\r?\n/);
  let replaced = false;
  const nextLines = lines.map((line) => {
    if (!replaced && PACK_SIZE_LINE_RE.test(line.trim())) {
      replaced = true;
      return packLine;
    }
    return line;
  });

  if (!replaced) {
    nextLines.push(packLine);
  }
  return nextLines.join('\n').slice(0, MAX_NOTES_LENGTH);
}

// ---------------------------------------------------------------------------
// Cell Sanitization & Counted Stock helpers
// ---------------------------------------------------------------------------

export function cellToCleanString(val: unknown): string {
  if (val === null || val === undefined) return '';

  let raw = '';
  if (typeof val === 'string') {
    raw = val;
  } else if (typeof val === 'number' || typeof val === 'boolean') {
    raw = String(val);
  } else if (val instanceof Date) {
    raw = Number.isNaN(val.getTime()) ? '' : val.toISOString().slice(0, 10);
  } else if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('error' in obj && typeof obj.error === 'string') {
      return '';
    }
    if ('result' in obj) {
      return cellToCleanString(obj.result);
    }
    if ('text' in obj) {
      return cellToCleanString(obj.text);
    }
    if (Array.isArray(obj.richText)) {
      raw = obj.richText
        .map((part) =>
          part && typeof part === 'object' && 'text' in part
            ? String((part as { text?: unknown }).text ?? '')
            : ''
        )
        .join('');
    } else {
      raw = '';
    }
  } else {
    raw = String(val);
  }

  const normalized = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (EXCEL_ERROR_TOKENS.has(normalized.toUpperCase())) return '';
  return normalized;
}

/**
 * Cleans optional text columns (หน่วยฐาน, บรรจุ, สถานที่เก็บ, บริษัทจำหน่าย).
 * Treats Excel XLOOKUP blank-cell fallback "0" and "-" as empty.
 */
export function cleanOptionalText(val: unknown): string {
  const str = cellToCleanString(val);
  if (!str || str === '0' || str === '-') return '';
  return str;
}

/**
 * Parses a counted stock cell.
 * IMPORTANT: 0 / "0" IS a valid zero count (out of stock), unlike optional text fields.
 */
export function parseCountedStock(val: unknown): {
  present: boolean;
  value?: number;
  error?: string;
} {
  if (val === null || val === undefined) return { present: false };

  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { present: false };
    if (val < 0) {
      return { present: true, error: 'จำนวนสต็อกต้องไม่ติดลบ' };
    }
    return { present: true, value: Math.round(val) };
  }

  const cleaned = cellToCleanString(val);
  if (!cleaned || cleaned === '-') return { present: false };

  const numericStr = cleaned.replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(numericStr)) {
    return { present: true, error: `ค่าสต็อก "${cleaned}" ไม่ใช่ตัวเลขที่ถูกต้อง` };
  }

  const num = Number(numericStr);
  if (!Number.isFinite(num) || num < 0) {
    return { present: true, error: 'จำนวนสต็อกต้องเป็นตัวเลขจำนวนเต็มตั้งแต่ 0 ขึ้นไป' };
  }
  return { present: true, value: Math.round(num) };
}

// ---------------------------------------------------------------------------
// Supplier & Warehouse Matching helpers
// ---------------------------------------------------------------------------

export function normalizeSupplierKey(name: string): string {
  return name.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function stripSupplierCodePrefix(name: string): string {
  return name.replace(SUPPLIER_CODE_PREFIX_RE, '').replace(/\s+/g, ' ').trim();
}

export function normalizeWarehouseKey(name: string): string {
  return name.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function generateWarehouseCode(
  name: string,
  index: number,
  usedCodes?: Set<string>
): string {
  const clean = name.trim();
  let base: string;
  if (clean.includes('หน้าร้าน')) base = 'FRONT';
  else if (clean.includes('หลังร้าน')) base = 'BACK';
  else {
    const ascii = clean
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6);
    base = ascii.length >= 2 ? ascii : `WH-${String(index + 1).padStart(2, '0')}`;
  }

  if (!usedCodes) return base;
  let candidate = base;
  let suffix = 2;
  while (usedCodes.has(candidate.toUpperCase())) {
    candidate = `${base}-${suffix}`;
    suffix++;
  }
  usedCodes.add(candidate.toUpperCase());
  return candidate;
}

interface ColumnMap {
  headerRowIndex: number;
  sku: number;
  name: number;
  unit: number;
  packSize: number;
  binLocation: number;
  supplierName: number;
}

function detectColumns(rawRows: unknown[][]): ColumnMap | null {
  const maxScan = Math.min(5, rawRows.length);
  for (let r = 0; r < maxScan; r++) {
    const row = rawRows[r];
    if (!Array.isArray(row)) continue;

    let sku = -1;
    let name = -1;
    let unit = -1;
    let packSize = -1;
    let binLocation = -1;
    let supplierName = -1;

    for (let c = 0; c < row.length; c++) {
      const header = cellToCleanString(row[c]).toLowerCase();
      if (!header) continue;
      if (sku === -1 && SKU_HEADER_ALIASES.has(header)) sku = c;
      else if (name === -1 && NAME_HEADER_ALIASES.has(header)) name = c;
      else if (unit === -1 && UNIT_HEADER_ALIASES.has(header)) unit = c;
      else if (packSize === -1 && PACK_HEADER_ALIASES.has(header)) packSize = c;
      else if (binLocation === -1 && BIN_HEADER_ALIASES.has(header)) binLocation = c;
      else if (supplierName === -1 && SUPPLIER_HEADER_ALIASES.has(header)) supplierName = c;
    }

    if (sku !== -1 && name !== -1) {
      return { headerRowIndex: r, sku, name, unit, packSize, binLocation, supplierName };
    }
  }
  return null;
}

/**
 * Inspects a sheet's header row and auto-detects optional counted stock & warehouse columns.
 */
export function inspectProductExcelSheet(rawRows: unknown[][]): ProductExcelSheetInspection | null {
  const colMap = detectColumns(rawRows);
  if (!colMap) return null;

  const headerRow = Array.isArray(rawRows[colMap.headerRowIndex])
    ? rawRows[colMap.headerRowIndex]
    : [];

  const headers: ProductExcelHeaderOption[] = [];
  let defaultStockColIndex: number | null = null;
  let defaultWarehouseColIndex: number | null = null;

  for (let c = 0; c < headerRow.length; c++) {
    const label = cellToCleanString(headerRow[c]);
    if (!label) continue;
    headers.push({
      index: c,
      colLetter: columnIndexToLetter(c),
      label,
    });
  }

  // Exact/priority match for counted stock column
  for (const alias of STOCK_HEADER_ALIASES) {
    const found = headers.find((h) => h.label.toLowerCase() === alias);
    if (found) {
      defaultStockColIndex = found.index;
      break;
    }
  }

  // Exact/priority match for warehouse/location column (excluding binLocation "สถานที่เก็บ")
  for (const alias of WAREHOUSE_HEADER_ALIASES) {
    const found = headers.find((h) => h.label.toLowerCase() === alias);
    if (found) {
      defaultWarehouseColIndex = found.index;
      break;
    }
  }

  return {
    headerRowIndex: colMap.headerRowIndex,
    headers,
    defaultStockColIndex,
    defaultWarehouseColIndex,
  };
}

// ---------------------------------------------------------------------------
// Pure Core Parser (Node & Browser safe)
// ---------------------------------------------------------------------------

interface DeduplicatedRow {
  sku: string;
  name: string;
  unit: string;
  packSize: string;
  binLocation: string;
  supplierName: string;
  warehouseName: string;
  rowNumber: number;
  sourceRows: number[];
}

interface PendingStockEntry {
  sku: string;
  warehouseKey: string;
  warehouseLabel: string;
  warehouseId?: string;
  warehouseTempKey?: string;
  isNewWarehouse: boolean;
  binLocation?: string;
  countedQty: number;
  sourceRows: number[];
}

export function parseProductExcelRows(
  rawRows: unknown[][],
  context: ProductExcelParseContext
): ProductExcelParseResult {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return {
      ok: false,
      error: 'ไฟล์ Excel ไม่มีข้อมูลหรือชีตว่างเปล่า',
    };
  }

  const colMap = detectColumns(rawRows);
  if (!colMap) {
    return {
      ok: false,
      error:
        'ไม่พบคอลัมน์ "รหัสสินค้า" และ "ชื่อสินค้า(เต็ม)" ในไฟล์ Excel กรุณาตรวจสอบหัวตารางหรือดาวน์โหลดไฟล์ตัวอย่าง',
    };
  }

  const stockColIndex =
    typeof context.stockColIndex === 'number' && context.stockColIndex >= 0
      ? context.stockColIndex
      : null;
  const warehouseColIndex =
    typeof context.warehouseColIndex === 'number' && context.warehouseColIndex >= 0
      ? context.warehouseColIndex
      : null;
  const existingWarehouses = context.existingWarehouses || [];
  const existingWarehouseStocks = context.existingWarehouseStocks || [];
  const autoCreateWarehouses = Boolean(context.autoCreateWarehouses);

  const warehouseById = new Map(existingWarehouses.map((w) => [w.id, w]));
  const warehouseByKey = new Map<string, WarehouseLocation>();
  const usedWarehouseCodes = new Set<string>();
  for (const wh of existingWarehouses) {
    warehouseByKey.set(normalizeWarehouseKey(wh.name), wh);
    warehouseByKey.set(normalizeWarehouseKey(wh.code), wh);
    if (wh.code) usedWarehouseCodes.add(wh.code.trim().toUpperCase());
  }

  const missingWarehousesMap = new Map<string, ProductExcelNewWarehouse>();
  const newWarehousesMap = new Map<string, ProductExcelNewWarehouse>();
  const recordMissingWarehouse = (rawWarehouseName: string): ProductExcelNewWarehouse => {
    const key = normalizeWarehouseKey(rawWarehouseName);
    let entry = missingWarehousesMap.get(key);
    if (!entry) {
      entry = {
        tempKey: key,
        name: rawWarehouseName,
        code: generateWarehouseCode(
          rawWarehouseName,
          existingWarehouses.length + missingWarehousesMap.size,
          usedWarehouseCodes
        ),
      };
      missingWarehousesMap.set(key, entry);
    }
    return entry;
  };

  const resolveWarehouseForRow = (
    rawWarehouseName: string
  ): {
    warehouseKey: string;
    warehouseLabel: string;
    warehouseId?: string;
    warehouseTempKey?: string;
    isNewWarehouse: boolean;
  } => {
    if (rawWarehouseName) {
      const key = normalizeWarehouseKey(rawWarehouseName);
      const matched = warehouseByKey.get(key);
      if (matched) {
        return {
          warehouseKey: `id:${matched.id}`,
          warehouseLabel: matched.name,
          warehouseId: matched.id,
          isNewWarehouse: false,
        };
      }
      const missingEntry = recordMissingWarehouse(rawWarehouseName);
      if (autoCreateWarehouses) {
        if (!newWarehousesMap.has(key)) {
          newWarehousesMap.set(key, missingEntry);
        }
        return {
          warehouseKey: `new:${key}`,
          warehouseLabel: missingEntry.name,
          warehouseTempKey: key,
          isNewWarehouse: true,
        };
      }
    }

    if (context.targetWarehouseId) {
      const targetWh = warehouseById.get(context.targetWarehouseId);
      if (targetWh) {
        return {
          warehouseKey: `id:${targetWh.id}`,
          warehouseLabel: targetWh.name,
          warehouseId: targetWh.id,
          isNewWarehouse: false,
        };
      }
    }

    return {
      warehouseKey: '__total__',
      warehouseLabel: 'สต็อกรวม',
      isNewWarehouse: false,
    };
  };

  const errors: ProductExcelRowError[] = [];
  const dedupedMap = new Map<string, DeduplicatedRow>();
  const stockEntriesBySku = new Map<string, Map<string, PendingStockEntry>>();
  let totalDataRows = 0;
  let skippedBlankCount = 0;
  let duplicateMergedCount = 0;

  for (let r = colMap.headerRowIndex + 1; r < rawRows.length; r++) {
    const row = Array.isArray(rawRows[r]) ? rawRows[r] : [];
    const rowNumber = r + 1; // 1-based Excel row number

    const rawSku = cellToCleanString(row[colMap.sku]);
    const rawName = cellToCleanString(row[colMap.name]);
    const unit = colMap.unit !== -1 ? cleanOptionalText(row[colMap.unit]) : '';
    const packSize = colMap.packSize !== -1 ? cleanOptionalText(row[colMap.packSize]) : '';
    const binLocation = colMap.binLocation !== -1 ? cleanOptionalText(row[colMap.binLocation]) : '';
    const supplierName =
      colMap.supplierName !== -1 ? cleanOptionalText(row[colMap.supplierName]) : '';
    const rawWarehouseName =
      warehouseColIndex !== null ? cleanOptionalText(row[warehouseColIndex]) : '';

    if (!rawSku && !rawName) {
      skippedBlankCount++;
      continue;
    }

    totalDataRows++;

    if (!rawSku) {
      errors.push({
        rowNumber,
        sku: '',
        name: rawName,
        message: 'ไม่พบรหัสสินค้า (SKU)',
      });
      continue;
    }

    if (!rawName) {
      errors.push({
        rowNumber,
        sku: rawSku.toUpperCase(),
        name: '',
        message: 'ไม่พบชื่อสินค้า(เต็ม)',
      });
      continue;
    }

    const sku = rawSku.toUpperCase();

    if (sku.length > MAX_SKU_LENGTH) {
      errors.push({
        rowNumber,
        sku: sku.slice(0, 32) + '…',
        name: rawName,
        message: `รหัสสินค้ายาวเกิน ${MAX_SKU_LENGTH} ตัวอักษร`,
      });
      continue;
    }

    if (rawName.length > MAX_NAME_LENGTH) {
      errors.push({
        rowNumber,
        sku,
        name: rawName.slice(0, 40) + '…',
        message: `ชื่อสินค้ายาวเกิน ${MAX_NAME_LENGTH} ตัวอักษร`,
      });
      continue;
    }

    let parsedStock: { present: boolean; value?: number; error?: string } = { present: false };
    if (stockColIndex !== null) {
      parsedStock = parseCountedStock(row[stockColIndex]);
      if (parsedStock.error) {
        errors.push({
          rowNumber,
          sku,
          name: rawName,
          message: parsedStock.error,
        });
        continue;
      }
    }

    const safeUnit = unit.length > MAX_UNIT_LENGTH ? unit.slice(0, MAX_UNIT_LENGTH) : unit;
    const safeBin =
      binLocation.length > MAX_BIN_LENGTH ? binLocation.slice(0, MAX_BIN_LENGTH) : binLocation;

    const existingDup = dedupedMap.get(sku);
    if (existingDup) {
      duplicateMergedCount++;
      existingDup.sourceRows.push(rowNumber);
      if (rawName) existingDup.name = rawName;
      if (safeUnit) existingDup.unit = safeUnit;
      if (packSize) existingDup.packSize = packSize;
      if (safeBin) existingDup.binLocation = safeBin;
      if (supplierName) existingDup.supplierName = supplierName;
      if (rawWarehouseName) existingDup.warehouseName = rawWarehouseName;
    } else {
      dedupedMap.set(sku, {
        sku,
        name: rawName,
        unit: safeUnit,
        packSize,
        binLocation: safeBin,
        supplierName,
        warehouseName: rawWarehouseName,
        rowNumber,
        sourceRows: [rowNumber],
      });
    }

    // Track missing/new storage locations even when stockColIndex is not selected
    if (rawWarehouseName && stockColIndex === null) {
      resolveWarehouseForRow(rawWarehouseName);
    }

    if (stockColIndex !== null && parsedStock.present && parsedStock.value !== undefined) {
      const whResolved = resolveWarehouseForRow(rawWarehouseName);
      let skuStockMap = stockEntriesBySku.get(sku);
      if (!skuStockMap) {
        skuStockMap = new Map();
        stockEntriesBySku.set(sku, skuStockMap);
      }
      const prevEntry = skuStockMap.get(whResolved.warehouseKey);
      if (prevEntry) {
        prevEntry.countedQty = parsedStock.value;
        if (safeBin) prevEntry.binLocation = safeBin;
        prevEntry.sourceRows.push(rowNumber);
      } else {
        skuStockMap.set(whResolved.warehouseKey, {
          sku,
          warehouseKey: whResolved.warehouseKey,
          warehouseLabel: whResolved.warehouseLabel,
          warehouseId: whResolved.warehouseId,
          warehouseTempKey: whResolved.warehouseTempKey,
          isNewWarehouse: whResolved.isNewWarehouse,
          binLocation: safeBin || undefined,
          countedQty: parsedStock.value,
          sourceRows: [rowNumber],
        });
      }
    }
  }

  // Build fast lookup maps for existing products, warehouse stocks, and suppliers
  const existingProductBySku = new Map<string, ProductItem>();
  for (const prod of context.existingProducts) {
    existingProductBySku.set(prod.sku.trim().toUpperCase(), prod);
  }

  const pwsByProduct = new Map<string, ProductWarehouseStock[]>();
  for (const row of existingWarehouseStocks) {
    const list = pwsByProduct.get(row.productId);
    if (list) list.push(row);
    else pwsByProduct.set(row.productId, [row]);
  }

  const getExistingWarehouseQty = (
    product: ProductItem | undefined,
    warehouseId?: string
  ): number => {
    if (!product) return 0;
    if (!warehouseId) return product.stockQty;
    const rows = pwsByProduct.get(product.id) || [];
    const direct = rows.find((r) => r.warehouseId === warehouseId);
    if (direct) return direct.stockQty;
    if (rows.length === 0 && product.warehouseId === warehouseId) {
      return product.stockQty;
    }
    return 0;
  };

  const supplierByExactKey = new Map<string, SupplierItem>();
  const supplierByStrippedKey = new Map<string, SupplierItem>();
  for (const sup of context.existingSuppliers) {
    supplierByExactKey.set(normalizeSupplierKey(sup.name), sup);
    const stripped = normalizeSupplierKey(stripSupplierCodePrefix(sup.name));
    if (stripped && !supplierByStrippedKey.has(stripped)) {
      supplierByStrippedKey.set(stripped, sup);
    }
  }

  const newSuppliersMap = new Map<string, ProductExcelNewSupplier>();
  const resolveSupplier = (
    rawSupplierName: string
  ): { supplierId?: string; supplierTempKey?: string; isNewSupplier: boolean } => {
    if (!rawSupplierName) return { isNewSupplier: false };
    const exactKey = normalizeSupplierKey(rawSupplierName);
    const exactMatch = supplierByExactKey.get(exactKey);
    if (exactMatch) {
      return { supplierId: exactMatch.id, isNewSupplier: false };
    }
    const strippedKey = normalizeSupplierKey(stripSupplierCodePrefix(rawSupplierName));
    if (strippedKey) {
      const strippedMatch = supplierByStrippedKey.get(strippedKey);
      if (strippedMatch) {
        return { supplierId: strippedMatch.id, isNewSupplier: false };
      }
    }
    if (!context.autoCreateSuppliers) {
      return { isNewSupplier: false };
    }
    if (!newSuppliersMap.has(exactKey)) {
      newSuppliersMap.set(exactKey, { tempKey: exactKey, name: rawSupplierName });
    }
    return { supplierTempKey: exactKey, isNewSupplier: true };
  };

  const items: ProductExcelPreviewItem[] = [];
  let createCount = 0;
  let updateCount = 0;
  let unchangedCount = 0;
  let stockUpdateCount = 0;

  for (const row of dedupedMap.values()) {
    const existing = existingProductBySku.get(row.sku);
    const supResolved = resolveSupplier(row.supplierName);
    const rowWhResolved = row.warehouseName ? resolveWarehouseForRow(row.warehouseName) : null;
    const pendingStocks = Array.from(stockEntriesBySku.get(row.sku)?.values() || []);

    const stockUpdates: ProductExcelStockPreview[] = pendingStocks.map((entry) => {
      if (!existing) {
        return {
          warehouseKey: entry.warehouseKey,
          warehouseLabel: entry.warehouseLabel,
          warehouseId: entry.warehouseId,
          warehouseTempKey: entry.warehouseTempKey,
          isNewWarehouse: entry.isNewWarehouse,
          binLocation: entry.binLocation,
          previousQty: undefined,
          newQty: entry.countedQty,
          delta: undefined,
          sourceRows: entry.sourceRows,
        };
      }
      const prevQty = getExistingWarehouseQty(existing, entry.warehouseId);
      return {
        warehouseKey: entry.warehouseKey,
        warehouseLabel: entry.warehouseLabel,
        warehouseId: entry.warehouseId,
        warehouseTempKey: entry.warehouseTempKey,
        isNewWarehouse: entry.isNewWarehouse,
        binLocation: entry.binLocation,
        previousQty: prevQty,
        newQty: entry.countedQty,
        delta: entry.countedQty - prevQty,
        sourceRows: entry.sourceRows,
      };
    });

    stockUpdateCount += stockUpdates.length;

    if (!existing) {
      createCount++;
      const nextUnit = row.unit || 'ชิ้น';
      const nextBin = row.binLocation || undefined;
      const nextNotes = mergePackSizeIntoNotes(undefined, row.packSize);
      const initialTotalStock = stockUpdates.reduce((sum, s) => sum + s.newQty, 0);
      const firstStockWithWh = stockUpdates.find((s) => s.warehouseId || s.warehouseTempKey);
      const resolvedWhId =
        firstStockWithWh?.warehouseId ||
        rowWhResolved?.warehouseId ||
        (!firstStockWithWh?.warehouseTempKey && !rowWhResolved?.warehouseTempKey
          ? context.targetWarehouseId || context.defaultWarehouseId
          : undefined) ||
        undefined;
      const resolvedWhTempKey =
        firstStockWithWh?.warehouseTempKey || rowWhResolved?.warehouseTempKey;
      const resolvedWhName =
        firstStockWithWh?.warehouseLabel || rowWhResolved?.warehouseLabel || '';

      items.push({
        action: 'create',
        rowNumber: row.rowNumber,
        sourceRows: row.sourceRows,
        sku: row.sku,
        name: row.name,
        unit: nextUnit,
        packSize: row.packSize,
        binLocation: row.binLocation,
        supplierName: row.supplierName,
        supplierId: supResolved.supplierId,
        supplierTempKey: supResolved.supplierTempKey,
        isNewSupplier: supResolved.isNewSupplier,
        warehouseName: resolvedWhName,
        warehouseId: resolvedWhId,
        warehouseTempKey: resolvedWhTempKey,
        isNewWarehouse: Boolean(resolvedWhTempKey),
        changedFields: [],
        stockUpdates,
        createPayload: {
          sku: row.sku,
          name: row.name,
          unit: nextUnit,
          costPrice: 0,
          sellingPrice: 0,
          stockQty: stockUpdates.length > 0 ? initialTotalStock : 0,
          minStock: 0,
          warehouseId: resolvedWhId,
          binLocation: nextBin,
          supplierId: supResolved.supplierId,
          status: 'active',
          notes: nextNotes,
        },
      });
      continue;
    }

    // Existing product: update catalog fields without overwriting blanks,
    // and never touch costPrice, sellingPrice, minStock, category, barcode, imageUrl, status.
    const changedFields: string[] = [];
    const nextName = row.name;
    const nextUnit = row.unit || existing.unit;
    const nextBinLocation = row.binLocation || existing.binLocation;
    const nextNotes = mergePackSizeIntoNotes(existing.notes, row.packSize);

    let nextSupplierId = existing.supplierId;
    let nextSupplierTempKey: string | undefined;
    let supplierChanged = false;

    if (row.supplierName) {
      if (supResolved.supplierId) {
        if (supResolved.supplierId !== existing.supplierId) {
          nextSupplierId = supResolved.supplierId;
          supplierChanged = true;
        }
      } else if (supResolved.supplierTempKey) {
        nextSupplierId = undefined;
        nextSupplierTempKey = supResolved.supplierTempKey;
        supplierChanged = true;
      }
    }

    let nextWarehouseId = existing.warehouseId;
    let nextWarehouseTempKey: string | undefined;
    let warehouseChanged = false;
    if (warehouseColIndex !== null && rowWhResolved) {
      if (rowWhResolved.warehouseId) {
        if (rowWhResolved.warehouseId !== existing.warehouseId) {
          nextWarehouseId = rowWhResolved.warehouseId;
          warehouseChanged = true;
        }
      } else if (rowWhResolved.warehouseTempKey) {
        nextWarehouseId = undefined;
        nextWarehouseTempKey = rowWhResolved.warehouseTempKey;
        warehouseChanged = true;
      }
    }

    const catalogChangedFields: string[] = [];
    if (nextName !== existing.name) catalogChangedFields.push('ชื่อสินค้า');
    if (nextUnit !== existing.unit) catalogChangedFields.push('หน่วยนับ');
    if ((nextBinLocation || '') !== (existing.binLocation || '')) {
      catalogChangedFields.push('สถานที่เก็บ');
    }
    if ((nextNotes || '') !== (existing.notes || '')) {
      catalogChangedFields.push('บรรจุ');
    }
    if (supplierChanged) {
      catalogChangedFields.push('ซัพพลายเออร์');
    }
    if (warehouseChanged) {
      catalogChangedFields.push('จุดจัดเก็บ');
    }

    changedFields.push(...catalogChangedFields);
    if (stockUpdates.length > 0) {
      changedFields.push('สต็อกนับใหม่');
    }

    if (changedFields.length === 0) {
      unchangedCount++;
      items.push({
        action: 'unchanged',
        rowNumber: row.rowNumber,
        sourceRows: row.sourceRows,
        sku: row.sku,
        name: existing.name,
        unit: existing.unit,
        packSize: row.packSize || extractPackSizeFromNotes(existing.notes),
        binLocation: existing.binLocation || '',
        supplierName: row.supplierName,
        supplierId: existing.supplierId,
        isNewSupplier: false,
        warehouseName: rowWhResolved?.warehouseLabel || '',
        warehouseId: existing.warehouseId,
        isNewWarehouse: false,
        changedFields: [],
        existingProductId: existing.id,
        stockUpdates: [],
      });
    } else {
      updateCount++;
      items.push({
        action: 'update',
        rowNumber: row.rowNumber,
        sourceRows: row.sourceRows,
        sku: row.sku,
        name: nextName,
        unit: nextUnit,
        packSize: row.packSize || extractPackSizeFromNotes(existing.notes),
        binLocation: nextBinLocation || '',
        supplierName: row.supplierName,
        supplierId: nextSupplierId,
        supplierTempKey: nextSupplierTempKey,
        isNewSupplier: Boolean(nextSupplierTempKey),
        warehouseName: rowWhResolved?.warehouseLabel || '',
        warehouseId: nextWarehouseId,
        warehouseTempKey: nextWarehouseTempKey,
        isNewWarehouse: Boolean(nextWarehouseTempKey),
        changedFields,
        existingProductId: existing.id,
        stockUpdates,
        updatePatch:
          catalogChangedFields.length > 0
            ? {
                name: nextName,
                unit: nextUnit,
                binLocation: nextBinLocation,
                supplierId: nextSupplierId,
                ...(warehouseChanged && nextWarehouseId ? { warehouseId: nextWarehouseId } : {}),
                notes: nextNotes,
              }
            : {},
      });
    }
  }

  return {
    ok: true,
    items,
    newSuppliers: Array.from(newSuppliersMap.values()),
    newWarehouses: Array.from(newWarehousesMap.values()),
    missingWarehouses: Array.from(missingWarehousesMap.values()),
    errors,
    summary: {
      totalDataRows,
      uniqueSkuCount: dedupedMap.size,
      createCount,
      updateCount,
      unchangedCount,
      stockUpdateCount,
      duplicateMergedCount,
      skippedBlankCount,
      errorCount: errors.length,
      newSuppliersCount: newSuppliersMap.size,
      newWarehousesCount: newWarehousesMap.size,
      missingWarehousesCount: missingWarehousesMap.size,
    },
  };
}

// ---------------------------------------------------------------------------
// Browser I/O Helpers (dynamically imported to keep initial bundle lean)
// ---------------------------------------------------------------------------

export async function readProductExcelWorkbook(
  file: File
): Promise<{ sheets: ProductExcelParsedSheet[]; defaultSheetName: string }> {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  const rawSheets = await readXlsxFile(file);
  const sheets: ProductExcelParsedSheet[] = rawSheets.map((s) => ({
    name: s.sheet,
    rows: s.data as unknown[][],
  }));
  const defaultSheetName =
    sheets.find((s) => s.name === PRODUCT_EXCEL_DEFAULT_SHEET)?.name ||
    sheets[0]?.name ||
    '';
  return { sheets, defaultSheetName };
}

function buildHeaderRow(headers: readonly string[]) {
  return headers.map((label) => ({
    value: label,
    fontWeight: 'bold' as const,
    backgroundColor: '#F3F4F6',
    textColor: '#111827',
    bottomBorderStyle: 'thin' as const,
    bottomBorderColor: '#D1D5DB',
  }));
}

export interface ExportProductsExcelOptions {
  warehouses?: WarehouseLocation[];
  warehouseStocks?: ProductWarehouseStock[];
  filterWarehouseId?: string;
  filename?: string;
}

export function buildExportProductRows(
  products: ProductItem[],
  suppliers: SupplierItem[],
  options: ExportProductsExcelOptions = {}
) {
  const supplierMap = new Map(suppliers.map((s) => [s.id, s.name]));
  const whMap = new Map((options.warehouses || []).map((w) => [w.id, w.name]));
  const pwsByProduct = new Map<string, ProductWarehouseStock[]>();
  for (const row of options.warehouseStocks || []) {
    const list = pwsByProduct.get(row.productId);
    if (list) list.push(row);
    else pwsByProduct.set(row.productId, [row]);
  }

  const filterWh =
    options.filterWarehouseId && options.filterWarehouseId !== 'all'
      ? options.filterWarehouseId
      : undefined;

  const dataRows: Array<Array<string | number>> = [];
  let seq = 1;

  for (const p of products) {
    const packSize = extractPackSizeFromNotes(p.notes);
    const supName = supplierMap.get(p.supplierId || '') || '';

    if (filterWh) {
      const wsRows = pwsByProduct.get(p.id) || [];
      const row = wsRows.find((r) => r.warehouseId === filterWh);
      const currentQty = row
        ? row.stockQty
        : p.warehouseId === filterWh
        ? p.stockQty
        : 0;
      const prevQty = row?.previousStockQty;
      dataRows.push([
        '',
        seq++,
        p.sku,
        p.name,
        p.unit,
        packSize,
        p.binLocation || '',
        supName,
        whMap.get(filterWh) || '',
        prevQty !== undefined ? prevQty : '',
        currentQty,
      ]);
      continue;
    }

    const wsRows = (pwsByProduct.get(p.id) || []).filter((r) => whMap.has(r.warehouseId));
    if (wsRows.length > 1) {
      for (const r of wsRows) {
        dataRows.push([
          '',
          seq++,
          p.sku,
          p.name,
          p.unit,
          packSize,
          r.binLocation || p.binLocation || '',
          supName,
          whMap.get(r.warehouseId) || '',
          r.previousStockQty !== undefined ? r.previousStockQty : '',
          r.stockQty,
        ]);
      }
      continue;
    }

    const single = wsRows[0];
    const whId = single?.warehouseId || p.warehouseId || '';
    const prevQty = single?.previousStockQty ?? p.previousStockQty;
    const currentQty = single ? single.stockQty : p.stockQty;
    dataRows.push([
      '',
      seq++,
      p.sku,
      p.name,
      p.unit,
      packSize,
      p.binLocation || '',
      supName,
      whMap.get(whId) || '',
      prevQty !== undefined ? prevQty : '',
      currentQty,
    ]);
  }

  return dataRows;
}

export async function exportProductsToExcel(
  products: ProductItem[],
  suppliers: SupplierItem[],
  options: ExportProductsExcelOptions = {}
): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const filename = options.filename || `kitten-stock-products-${getTodayDateString()}.xlsx`;
  const rows = [
    buildHeaderRow(PRODUCT_EXCEL_EXPORT_HEADERS),
    ...buildExportProductRows(products, suppliers, options),
  ];

  await writeXlsxFile(rows, {
    sheet: PRODUCT_EXCEL_DEFAULT_SHEET,
    columns: PRODUCT_EXCEL_COLUMN_WIDTHS.map((width) => ({ width })),
    stickyRowsCount: 1,
  }).toFile(filename);
}

export async function downloadProductExcelTemplate(): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');

  const rows = [
    buildHeaderRow(PRODUCT_EXCEL_EXPORT_HEADERS),
    [
      '',
      1,
      'P-823',
      'มายซีน 900 กรัม.(WG)',
      'ชิ้น',
      '20x900 กรัม',
      'เชลล์1/1',
      'SPR-89: บริษัท ซาโกร(ประเทศไทย)จำกัด (ยา)',
      'หน้าร้าน',
      5,
      10,
    ],
    [
      '',
      2,
      'P-823',
      'มายซีน 900 กรัม.(WG)',
      'ชิ้น',
      '20x900 กรัม',
      'โกดังหลัง',
      'SPR-89: บริษัท ซาโกร(ประเทศไทย)จำกัด (ยา)',
      'หลังร้าน',
      0,
      20,
    ],
  ];

  await writeXlsxFile(rows, {
    sheet: PRODUCT_EXCEL_DEFAULT_SHEET,
    columns: PRODUCT_EXCEL_COLUMN_WIDTHS.map((width) => ({ width })),
    stickyRowsCount: 1,
  }).toFile('kitten-stock-product-template.xlsx');
}
