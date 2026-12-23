import { getTodayDateString } from '@/lib/format';
import type { ProductItem, SupplierItem } from '@/types/inventory';

export const PRODUCT_EXCEL_DEFAULT_SHEET = 'รวมเช็คตามบริษัท';

/**
 * Exact column names and ordering matching the user's reference Excel workbook.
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

const PRODUCT_EXCEL_COLUMN_WIDTHS = [14, 8, 16, 44, 12, 22, 22, 38];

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
  changedFields: string[];
  existingProductId?: string;
  createPayload?: Omit<ProductItem, 'id' | 'inventoryId' | 'updatedAt'>;
  updatePatch?: Partial<
    Pick<ProductItem, 'name' | 'unit' | 'binLocation' | 'supplierId' | 'notes'>
  >;
}

export interface ProductExcelSummary {
  totalDataRows: number;
  uniqueSkuCount: number;
  createCount: number;
  updateCount: number;
  unchangedCount: number;
  duplicateMergedCount: number;
  skippedBlankCount: number;
  errorCount: number;
  newSuppliersCount: number;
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
      errors: ProductExcelRowError[];
      summary: ProductExcelSummary;
    };

export interface ProductExcelParseContext {
  existingProducts: ProductItem[];
  existingSuppliers: SupplierItem[];
  defaultWarehouseId?: string;
  autoCreateSuppliers: boolean;
}

export interface ProductExcelParsedSheet {
  name: string;
  rows: unknown[][];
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
// Cell Sanitization helpers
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

// ---------------------------------------------------------------------------
// Supplier Matching helpers
// ---------------------------------------------------------------------------

export function normalizeSupplierKey(name: string): string {
  return name.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function stripSupplierCodePrefix(name: string): string {
  return name.replace(SUPPLIER_CODE_PREFIX_RE, '').replace(/\s+/g, ' ').trim();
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
  rowNumber: number;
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

  const errors: ProductExcelRowError[] = [];
  const dedupedMap = new Map<string, DeduplicatedRow>();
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

    const safeUnit = unit.length > MAX_UNIT_LENGTH ? unit.slice(0, MAX_UNIT_LENGTH) : unit;
    const safeBin =
      binLocation.length > MAX_BIN_LENGTH ? binLocation.slice(0, MAX_BIN_LENGTH) : binLocation;

    const existingDup = dedupedMap.get(sku);
    if (existingDup) {
      duplicateMergedCount++;
      existingDup.sourceRows.push(rowNumber);
      // Merge non-empty values (prefer latest non-empty value)
      if (rawName) existingDup.name = rawName;
      if (safeUnit) existingDup.unit = safeUnit;
      if (packSize) existingDup.packSize = packSize;
      if (safeBin) existingDup.binLocation = safeBin;
      if (supplierName) existingDup.supplierName = supplierName;
    } else {
      dedupedMap.set(sku, {
        sku,
        name: rawName,
        unit: safeUnit,
        packSize,
        binLocation: safeBin,
        supplierName,
        rowNumber,
        sourceRows: [rowNumber],
      });
    }
  }

  // Build fast lookup maps for existing products and suppliers
  const existingProductBySku = new Map<string, ProductItem>();
  for (const prod of context.existingProducts) {
    existingProductBySku.set(prod.sku.trim().toUpperCase(), prod);
  }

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

  for (const row of dedupedMap.values()) {
    const existing = existingProductBySku.get(row.sku);
    const supResolved = resolveSupplier(row.supplierName);

    if (!existing) {
      createCount++;
      const nextUnit = row.unit || 'ชิ้น';
      const nextBin = row.binLocation || undefined;
      const nextNotes = mergePackSizeIntoNotes(undefined, row.packSize);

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
        changedFields: [],
        createPayload: {
          sku: row.sku,
          name: row.name,
          unit: nextUnit,
          costPrice: 0,
          sellingPrice: 0,
          stockQty: 0,
          minStock: 0,
          warehouseId: context.defaultWarehouseId || undefined,
          binLocation: nextBin,
          supplierId: supResolved.supplierId,
          status: 'active',
          notes: nextNotes,
        },
      });
      continue;
    }

    // Existing product: NEVER overwrite stockQty, prices, minStock, category, warehouse, barcode, status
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

    if (nextName !== existing.name) changedFields.push('ชื่อสินค้า');
    if (nextUnit !== existing.unit) changedFields.push('หน่วยนับ');
    if ((nextBinLocation || '') !== (existing.binLocation || '')) {
      changedFields.push('สถานที่เก็บ');
    }
    if ((nextNotes || '') !== (existing.notes || '')) {
      changedFields.push('บรรจุ');
    }
    if (supplierChanged) {
      changedFields.push('ซัพพลายเออร์');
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
        changedFields: [],
        existingProductId: existing.id,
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
        changedFields,
        existingProductId: existing.id,
        updatePatch: {
          name: nextName,
          unit: nextUnit,
          binLocation: nextBinLocation,
          supplierId: nextSupplierId,
          notes: nextNotes,
        },
      });
    }
  }

  return {
    ok: true,
    items,
    newSuppliers: Array.from(newSuppliersMap.values()),
    errors,
    summary: {
      totalDataRows,
      uniqueSkuCount: dedupedMap.size,
      createCount,
      updateCount,
      unchangedCount,
      duplicateMergedCount,
      skippedBlankCount,
      errorCount: errors.length,
      newSuppliersCount: newSuppliersMap.size,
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

function buildHeaderRow() {
  return PRODUCT_EXCEL_HEADERS.map((label) => ({
    value: label,
    fontWeight: 'bold' as const,
    backgroundColor: '#F3F4F6',
    textColor: '#111827',
    bottomBorderStyle: 'thin' as const,
    bottomBorderColor: '#D1D5DB',
  }));
}

export async function exportProductsToExcel(
  products: ProductItem[],
  suppliers: SupplierItem[],
  filename = `kitten-stock-products-${getTodayDateString()}.xlsx`
): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const supplierMap = new Map(suppliers.map((s) => [s.id, s.name]));

  const rows = [
    buildHeaderRow(),
    ...products.map((p, idx) => [
      '',
      idx + 1,
      p.sku,
      p.name,
      p.unit,
      extractPackSizeFromNotes(p.notes),
      p.binLocation || '',
      supplierMap.get(p.supplierId || '') || '',
    ]),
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
    buildHeaderRow(),
    [
      '',
      1,
      'P-823',
      'มายซีน 900 กรัม.(WG)',
      'ชิ้น',
      '20x900 กรัม',
      'เชลล์1/1',
      'SPR-89: บริษัท ซาโกร(ประเทศไทย)จำกัด (ยา)',
    ],
    [
      '',
      2,
      'P-1228',
      'ไลก้าร์-เอกซ์ 1 กก. (เม็ด)',
      'ถุง',
      '20x1 กก.',
      'เชลล์1/1',
      'SPR-1: บริษัท ออสก้าร์ อะโกร จำกัด',
    ],
  ];

  await writeXlsxFile(rows, {
    sheet: PRODUCT_EXCEL_DEFAULT_SHEET,
    columns: PRODUCT_EXCEL_COLUMN_WIDTHS.map((width) => ({ width })),
    stickyRowsCount: 1,
  }).toFile('kitten-stock-product-template.xlsx');
}
