'use client';

import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Tooltip } from '@/components/ui/Tooltip';
import {
  useInventory,
  type BulkImportProgress,
  type BulkImportStockUpdateInput,
} from '@/context/InventoryContext';
import { formatNumber } from '@/lib/format';
import { canPerformAction } from '@/lib/permissions';
import {
  downloadProductExcelTemplate,
  inspectProductExcelSheet,
  parseProductExcelRows,
  PRODUCT_EXCEL_EXPORT_HEADERS,
  readProductExcelWorkbook,
  type ProductExcelParsedSheet,
  type ProductExcelPreviewItem,
} from '@/lib/productExcel';

interface ProductExcelImportModalProps {
  open: boolean;
  onClose: () => void;
}

type PreviewFilterTab = 'all' | 'create' | 'update' | 'unchanged' | 'errors';

const PREVIEW_PAGE_SIZE = 25;

export const ProductExcelImportModal: React.FC<ProductExcelImportModalProps> = ({
  open,
  onClose,
}) => {
  const {
    activeInventory,
    currentMembership,
    products,
    suppliers,
    warehouses,
    warehouseStocks,
    saveWarehouse,
    bulkCreateWarehouses,
    bulkImportProducts,
    showToast,
  } = useInventory();

  const canManageSuppliers = canPerformAction(currentMembership, 'manage_suppliers');
  const canManageCategories = canPerformAction(currentMembership, 'manage_categories');
  const canStockAdjust = canPerformAction(currentMembership, 'stock_adjust');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<ProductExcelParsedSheet[]>([]);
  const [activeSheetName, setActiveSheetName] = useState('');
  const [stockColIndex, setStockColIndex] = useState<number | null>(null);
  const [warehouseColIndex, setWarehouseColIndex] = useState<number | null>(null);
  const [targetWarehouseId, setTargetWarehouseId] = useState<string>('');
  const [autoCreateSuppliers, setAutoCreateSuppliers] = useState(canManageSuppliers);
  const [autoCreateWarehouses, setAutoCreateWarehouses] = useState(canManageCategories);
  const [parsing, setParsing] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [fileError, setFileError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [filterTab, setFilterTab] = useState<PreviewFilterTab>('all');
  const [previewPage, setPreviewPage] = useState(1);
  const [creatingWarehouses, setCreatingWarehouses] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<BulkImportProgress | null>(null);

  const defaultWarehouseId = useMemo(
    () => warehouses.find((w) => w.isDefault)?.id || warehouses[0]?.id || '',
    [warehouses]
  );

  // Sync default toggles and reset stale targetWarehouseId when switching inventories
  useEffect(() => {
    if (open) {
      setAutoCreateSuppliers(canManageSuppliers);
      setAutoCreateWarehouses(canManageCategories);
      if (targetWarehouseId && !warehouses.some((w) => w.id === targetWarehouseId)) {
        setTargetWarehouseId(defaultWarehouseId);
      } else if (!targetWarehouseId && defaultWarehouseId) {
        setTargetWarehouseId(defaultWarehouseId);
      }
    }
  }, [open, canManageSuppliers, canManageCategories, warehouses, defaultWarehouseId, targetWarehouseId]);

  const resetState = useCallback(() => {
    setFileName('');
    setSheets([]);
    setActiveSheetName('');
    setStockColIndex(null);
    setWarehouseColIndex(null);
    setTargetWarehouseId(defaultWarehouseId);
    setFileError('');
    setParsing(false);
    setIsDragging(false);
    setFilterTab('all');
    setPreviewPage(1);
    setImporting(false);
    setProgress(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [defaultWarehouseId]);

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  const activeSheet = useMemo(
    () => sheets.find((s) => s.name === activeSheetName) || sheets[0] || null,
    [sheets, activeSheetName]
  );

  const sheetInspection = useMemo(
    () => (activeSheet ? inspectProductExcelSheet(activeSheet.rows) : null),
    [activeSheet]
  );

  const applySheetDefaults = useCallback(
    (sheet: ProductExcelParsedSheet) => {
      const inspected = inspectProductExcelSheet(sheet.rows);
      setStockColIndex(canStockAdjust ? (inspected?.defaultStockColIndex ?? null) : null);
      setWarehouseColIndex(inspected?.defaultWarehouseColIndex ?? null);
      setTargetWarehouseId((prev) => prev || defaultWarehouseId);
    },
    [canStockAdjust, defaultWarehouseId]
  );

  const hasFrontWarehouse = useMemo(
    () => warehouses.some((w) => w.name.includes('หน้าร้าน')),
    [warehouses]
  );
  const hasBackWarehouse = useMemo(
    () => warehouses.some((w) => w.name.includes('หลังร้าน')),
    [warehouses]
  );

  const handleQuickCreateWarehouse = (name: string, code: string) => {
    if (!canManageCategories || importing || creatingWarehouses) return;
    const newId = saveWarehouse({ name, code });
    if (newId) {
      setTargetWarehouseId(newId);
    }
  };

  const handleCreateMissingWarehousesNow = async () => {
    if (!parseResult || !parseResult.ok || !canManageCategories || importing || creatingWarehouses) {
      return;
    }
    if (parseResult.missingWarehouses.length === 0) return;
    setCreatingWarehouses(true);
    const res = await bulkCreateWarehouses(
      parseResult.missingWarehouses.map((w) => ({ name: w.name, code: w.code }))
    );
    setCreatingWarehouses(false);
    if (res.ok && res.created.length > 0 && !targetWarehouseId) {
      setTargetWarehouseId(res.created[0].id);
    }
  };

  const parseResult = useMemo(() => {
    if (!activeSheet) return null;
    return parseProductExcelRows(activeSheet.rows, {
      existingProducts: products,
      existingSuppliers: suppliers,
      existingWarehouses: warehouses,
      existingWarehouseStocks: warehouseStocks,
      defaultWarehouseId: defaultWarehouseId || undefined,
      targetWarehouseId: targetWarehouseId || undefined,
      stockColIndex: canStockAdjust ? stockColIndex : null,
      warehouseColIndex,
      autoCreateSuppliers: canManageSuppliers && autoCreateSuppliers,
      autoCreateWarehouses: canManageCategories && autoCreateWarehouses,
    });
  }, [
    activeSheet,
    products,
    suppliers,
    warehouses,
    warehouseStocks,
    defaultWarehouseId,
    targetWarehouseId,
    canStockAdjust,
    stockColIndex,
    warehouseColIndex,
    canManageSuppliers,
    autoCreateSuppliers,
    canManageCategories,
    autoCreateWarehouses,
  ]);

  const processFile = useCallback(
    async (file: File) => {
      setFileError('');
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.xlsx')) {
        setFileError('รองรับเฉพาะไฟล์ Excel นามสกุล .xlsx เท่านั้น');
        return;
      }

      setParsing(true);
      try {
        const workbook = await readProductExcelWorkbook(file);
        if (workbook.sheets.length === 0) {
          setFileError('ไม่พบชีตข้อมูลในไฟล์ Excel');
          setSheets([]);
          setFileName('');
          return;
        }
        const initialSheet =
          workbook.sheets.find((s) => s.name === workbook.defaultSheetName) || workbook.sheets[0];
        setFileName(file.name);
        setSheets(workbook.sheets);
        setActiveSheetName(workbook.defaultSheetName);
        if (initialSheet) applySheetDefaults(initialSheet);
        setFilterTab('all');
        setPreviewPage(1);
      } catch (err) {
        setFileError(
          err instanceof Error
            ? `ไม่สามารถอ่านไฟล์ Excel ได้: ${err.message}`
            : 'ไม่สามารถอ่านไฟล์ Excel ได้ กรุณาตรวจสอบไฟล์อีกครั้ง'
        );
        setSheets([]);
        setFileName('');
      } finally {
        setParsing(false);
      }
    },
    [applySheetDefaults]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (parsing || importing) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      await downloadProductExcelTemplate();
      showToast('ดาวน์โหลดไฟล์ตัวอย่าง Excel แล้ว');
    } catch (err) {
      showToast(
        err instanceof Error
          ? `ดาวน์โหลดไฟล์ตัวอย่างไม่สำเร็จ: ${err.message}`
          : 'ดาวน์โหลดไฟล์ตัวอย่างไม่สำเร็จ',
        'error'
      );
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!parseResult || !parseResult.ok || importing) return;

    const toCreate = parseResult.items
      .filter(
        (
          item
        ): item is ProductExcelPreviewItem & {
          createPayload: NonNullable<ProductExcelPreviewItem['createPayload']>;
        } => item.action === 'create' && Boolean(item.createPayload)
      )
      .map((item) => ({
        payload: item.createPayload,
        supplierTempKey: item.supplierTempKey,
        warehouseTempKey: item.warehouseTempKey,
      }));

    const toUpdate = parseResult.items
      .filter(
        (
          item
        ): item is ProductExcelPreviewItem & {
          existingProductId: string;
          updatePatch: NonNullable<ProductExcelPreviewItem['updatePatch']>;
        } => item.action === 'update' && Boolean(item.existingProductId) && Boolean(item.updatePatch)
      )
      .map((item) => ({
        productId: item.existingProductId,
        patch: item.updatePatch,
        supplierTempKey: item.supplierTempKey,
        warehouseTempKey: item.warehouseTempKey,
      }));

    const stockUpdates: BulkImportStockUpdateInput[] = [];
    if (canStockAdjust && stockColIndex !== null) {
      for (const item of parseResult.items) {
        for (const su of item.stockUpdates) {
          stockUpdates.push({
            sku: item.sku,
            productId: item.existingProductId,
            warehouseId: su.warehouseId,
            warehouseTempKey: su.warehouseTempKey,
            binLocation: su.binLocation,
            countedQty: su.newQty,
          });
        }
      }
    }

    if (toCreate.length === 0 && toUpdate.length === 0 && stockUpdates.length === 0) return;

    setImporting(true);
    setProgress(null);
    const res = await bulkImportProducts({
      newSuppliers: canManageSuppliers && autoCreateSuppliers ? parseResult.newSuppliers : [],
      newWarehouses: canManageCategories && autoCreateWarehouses ? parseResult.newWarehouses : [],
      toCreate,
      toUpdate,
      stockUpdates,
      recordMovements: canStockAdjust,
      onProgress: (p) => setProgress(p),
    });
    setImporting(false);
    setProgress(null);

    if (res.ok) {
      resetState();
      onClose();
    }
  };

  const filteredItems = useMemo(() => {
    if (!parseResult || !parseResult.ok) return [];
    if (filterTab === 'errors') return [];
    if (filterTab === 'all') return parseResult.items;
    return parseResult.items.filter((item) => item.action === filterTab);
  }, [parseResult, filterTab]);

  const activeListCount =
    parseResult && parseResult.ok
      ? filterTab === 'errors'
        ? parseResult.errors.length
        : filteredItems.length
      : 0;
  const totalPages = Math.max(1, Math.ceil(activeListCount / PREVIEW_PAGE_SIZE));
  const safePage = Math.min(previewPage, totalPages);
  const pageStart = (safePage - 1) * PREVIEW_PAGE_SIZE;

  const pagedItems = useMemo(
    () => filteredItems.slice(pageStart, pageStart + PREVIEW_PAGE_SIZE),
    [filteredItems, pageStart]
  );

  const pagedErrors = useMemo(() => {
    if (!parseResult || !parseResult.ok || filterTab !== 'errors') return [];
    return parseResult.errors.slice(pageStart, pageStart + PREVIEW_PAGE_SIZE);
  }, [parseResult, filterTab, pageStart]);

  const actionableCount =
    parseResult && parseResult.ok
      ? parseResult.summary.createCount + parseResult.summary.updateCount
      : 0;

  const showStockColumn = canStockAdjust && stockColIndex !== null;

  const progressPercent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  const displayHeaders = PRODUCT_EXCEL_EXPORT_HEADERS.filter((h) => h.length > 0);

  const progressLabel =
    progress?.phase === 'suppliers'
      ? 'กำลังสร้างซัพพลายเออร์ใหม่...'
      : progress?.phase === 'warehouses'
      ? 'กำลังสร้างจุดจัดเก็บใหม่...'
      : progress?.phase === 'stocks'
      ? 'กำลังอัพเดทสต็อกแยกจุดจัดเก็บ...'
      : 'กำลังนำเข้าและอัพเดทสินค้า...';

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="นำเข้าสินค้า & อัพเดทสต็อกนับใหม่จาก Excel"
      subtitle={`คลัง: ${activeInventory?.name || '-'} · เพิ่มสินค้าใหม่ อัพเดทข้อมูล และเก็บประวัติสต็อกเดิม/ล่าสุด`}
      maxWidthClass="sm:max-w-5xl"
    >
      <div className="space-y-4">
        {/* Stage 1: Upload File */}
        {!activeSheet && (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !parsing && fileInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-(--text-primary) bg-(--bg-subtle)'
                  : 'border-(--border-hairline) bg-(--bg-subtle)/50 hover:border-(--border-strong) hover:bg-(--bg-subtle)'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-(--bg-surface) border border-(--border-hairline) text-(--text-primary)">
                {parsing ? (
                  <Loader2 size={22} className="animate-spin" />
                ) : (
                  <Upload size={22} />
                )}
              </div>
              <div className="text-sm font-medium text-(--text-primary)">
                {parsing
                  ? 'กำลังอ่านข้อมูลจากไฟล์ Excel...'
                  : 'ลากไฟล์ .xlsx มาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์'}
              </div>
              <p className="mt-1 text-xs text-(--text-secondary)">
                รองรับไฟล์ตามรูปแบบตัวอย่าง (ชีต “รวมเช็คตามบริษัท”) และเลือกคอลัมน์สต็อกนับใหม่/จุดจัดเก็บได้เอง
              </p>
            </div>

            {fileError && (
              <div className="flex items-start gap-2 rounded-lg border border-(--pastel-rose-text)/25 bg-(--pastel-rose-bg) px-3.5 py-2.5 text-xs text-(--pastel-rose-text)">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{fileError}</span>
              </div>
            )}

            <div className="ks-card p-4 space-y-2.5 bg-(--bg-subtle)/40">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-semibold text-(--text-primary) inline-flex items-center gap-1.5">
                  <FileSpreadsheet size={14} className="text-(--pastel-sage-text)" />
                  รูปแบบคอลัมน์ที่รองรับ (เรียงตามไฟล์ตัวอย่าง + คอลัมน์สต็อกพร้อมใช้)
                </div>
                <button
                  type="button"
                  disabled={downloadingTemplate}
                  onClick={handleDownloadTemplate}
                  className="ks-btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                >
                  {downloadingTemplate ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Download size={13} />
                  )}
                  ดาวน์โหลดไฟล์ตัวอย่าง (.xlsx)
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {displayHeaders.map((col) => (
                  <span
                    key={col}
                    className={`ks-badge ${
                      col === 'รหัสสินค้า' || col === 'ชื่อสินค้า(เต็ม)'
                        ? 'ks-badge-info'
                        : col === 'จุดจัดเก็บ' || col === 'สต็อกนับใหม่' || col === 'สต็อกเดิม'
                        ? 'ks-badge-positive'
                        : 'ks-badge-neutral'
                    }`}
                  >
                    {col}
                    {(col === 'รหัสสินค้า' || col === 'ชื่อสินค้า(เต็ม)') && ' *'}
                  </span>
                ))}
              </div>
              <ul className="text-[11.5px] text-(--text-secondary) space-y-1 list-disc pl-4">
                <li>
                  <strong className="text-(--text-primary)">อัพเดทสต็อกนับใหม่</strong> — ยอดล่าสุดเดิมจะถูกย้ายไปเก็บที่ <span className="font-medium text-(--text-primary)">สต็อกเดิม</span> และค่านับใหม่จะแสดงเป็น <span className="font-medium text-(--text-primary)">สต็อกล่าสุด</span> พร้อมส่วนต่าง (+/-)
                </li>
                <li>
                  <strong className="text-(--text-primary)">รองรับหลายจุดจัดเก็บ</strong> — เลือกได้ว่าเป็นสต็อก <span className="font-medium text-(--text-primary)">หน้าร้าน / หลังร้าน</span> หรือแมปจากคอลัมน์ในไฟล์ Excel เพื่อแยกยอดแต่ละจุด
                </li>
                <li>
                  ระบบกรอง <code className="font-mono-num">#N/A</code>, ค่า <code className="font-mono-num">0</code> จากสูตร XLOOKUP ในช่องข้อความ, แถวว่าง และรวมรหัสสินค้าที่ซ้ำให้อัตโนมัติ
                </li>
              </ul>
            </div>

            <div className="flex justify-end pt-2 border-t border-(--border-hairline)">
              <button
                type="button"
                onClick={handleClose}
                className="ks-btn-secondary px-3.5 py-2 text-xs"
              >
                ปิด
              </button>
            </div>
          </>
        )}

        {/* Stage 2: Preview & Confirm */}
        {activeSheet && (
          <>
            {/* File info bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-(--border-hairline) bg-(--bg-subtle) px-3.5 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet size={16} className="shrink-0 text-(--pastel-sage-text)" />
                <span className="text-xs font-medium text-(--text-primary) truncate">
                  {fileName}
                </span>
                {sheets.length > 1 && (
                  <select
                    value={activeSheetName}
                    disabled={importing}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setActiveSheetName(nextName);
                      const nextSheet = sheets.find((s) => s.name === nextName);
                      if (nextSheet) applySheetDefaults(nextSheet);
                      setFilterTab('all');
                      setPreviewPage(1);
                    }}
                    aria-label="เลือกชีต"
                    className="ks-input py-1 px-2 text-xs w-auto max-w-[180px]"
                  >
                    {sheets.map((s) => (
                      <option key={s.name} value={s.name}>
                        ชีต: {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                disabled={importing}
                onClick={resetState}
                className="ks-btn-ghost px-2.5 py-1 text-xs inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
              >
                <RefreshCw size={12} />
                เปลี่ยนไฟล์
              </button>
            </div>

            {/* Header validation error */}
            {parseResult && !parseResult.ok && (
              <div className="flex items-start gap-2 rounded-lg border border-(--pastel-rose-text)/25 bg-(--pastel-rose-bg) px-3.5 py-3 text-xs text-(--pastel-rose-text)">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{parseResult.error}</span>
              </div>
            )}

            {/* Stock & Location Mapping Card */}
            {parseResult && parseResult.ok && sheetInspection && (
              <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-(--text-primary) inline-flex items-center gap-1.5">
                    <MapPin size={14} className="text-(--pastel-slate-text)" />
                    ตั้งค่าการอัพเดทสต็อกนับใหม่และจุดจัดเก็บ
                  </div>
                  {canManageCategories && (!hasFrontWarehouse || !hasBackWarehouse) && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {!hasFrontWarehouse && (
                        <button
                          type="button"
                          disabled={importing || creatingWarehouses}
                          onClick={() => handleQuickCreateWarehouse('หน้าร้าน', 'FRONT')}
                          className="ks-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Plus size={11} />
                          สร้างจุด “หน้าร้าน”
                        </button>
                      )}
                      {!hasBackWarehouse && (
                        <button
                          type="button"
                          disabled={importing || creatingWarehouses}
                          onClick={() => handleQuickCreateWarehouse('หลังร้าน', 'BACK')}
                          className="ks-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Plus size={11} />
                          สร้างจุด “หลังร้าน”
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
                      คอลัมน์สต็อกนับใหม่
                    </label>
                    <Tooltip
                      content={
                        canStockAdjust
                          ? 'เลือกคอลัมน์ที่มีจำนวนนับใหม่ หากยังไม่ต้องการอัพเดทสต็อกให้เลือก “ไม่อัพเดทสต็อก”'
                          : 'บัญชีของคุณไม่มีสิทธิ์ปรับยอดสต็อก'
                      }
                    >
                      <select
                        value={canStockAdjust && stockColIndex !== null ? String(stockColIndex) : ''}
                        disabled={!canStockAdjust || importing}
                        onChange={(e) => {
                          const val = e.target.value;
                          setStockColIndex(val === '' ? null : Number(val));
                          setPreviewPage(1);
                        }}
                        className="ks-input py-1.5 text-xs"
                      >
                        <option value="">— ไม่อัพเดทสต็อก (เฉพาะข้อมูลสินค้า) —</option>
                        {sheetInspection.headers.map((h) => (
                          <option key={h.index} value={String(h.index)}>
                            คอลัมน์ {h.colLetter}: {h.label}
                          </option>
                        ))}
                      </select>
                    </Tooltip>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
                      จุดจัดเก็บปลายทาง (ค่าเริ่มต้น)
                    </label>
                    <select
                      value={targetWarehouseId}
                      disabled={!canStockAdjust || stockColIndex === null || importing}
                      onChange={(e) => {
                        setTargetWarehouseId(e.target.value);
                        setPreviewPage(1);
                      }}
                      className="ks-input py-1.5 text-xs disabled:opacity-50"
                    >
                      <option value="">— ไม่ระบุจุด (อัพเดทสต็อกรวม) —</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
                      คอลัมน์ระบุจุดจัดเก็บในไฟล์ (ตัวเลือก)
                    </label>
                    <select
                      value={warehouseColIndex !== null ? String(warehouseColIndex) : ''}
                      disabled={importing || creatingWarehouses}
                      onChange={(e) => {
                        const val = e.target.value;
                        setWarehouseColIndex(val === '' ? null : Number(val));
                        setPreviewPage(1);
                      }}
                      className="ks-input py-1.5 text-xs disabled:opacity-50"
                    >
                      <option value="">— ใช้จุดจัดเก็บที่เลือกด้านซ้าย —</option>
                      {sheetInspection.headers.map((h) => (
                        <option key={h.index} value={String(h.index)}>
                          คอลัมน์ {h.colLetter}: {h.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Fast-create missing locations banner */}
                {parseResult.missingWarehouses.length > 0 && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-(--border-hairline) bg-(--pastel-slate-bg) px-3.5 py-2.5 text-xs">
                    <div className="space-y-1.5 min-w-0">
                      <div className="font-semibold text-(--pastel-slate-text) inline-flex items-center gap-1.5">
                        <MapPin size={13} />
                        พบสถานที่เก็บใหม่ในไฟล์ Excel ที่ยังไม่มีในระบบ ({parseResult.missingWarehouses.length} แห่ง)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {parseResult.missingWarehouses.map((wh) => (
                          <span
                            key={wh.tempKey}
                            className="inline-flex items-center gap-1 rounded-full bg-(--bg-surface) border border-(--border-hairline) px-2 py-0.5 text-[11px] text-(--text-primary)"
                          >
                            {wh.name}
                            <span className="font-mono-num text-[10px] text-(--text-muted)">
                              ({wh.code})
                            </span>
                          </span>
                        ))}
                      </div>
                      <p className="text-[11px] text-(--pastel-slate-text)">
                        {canManageCategories && autoCreateWarehouses
                          ? 'ระบบจะเพิ่มสถานที่เก็บเหล่านี้ให้อัตโนมัติเมื่อกดยืนยันนำเข้า หรือกดสร้างล่วงหน้าได้ทันที'
                          : canManageCategories
                          ? 'กดปุ่มด้านขวาเพื่อสร้างสถานที่เก็บทั้งหมดให้อัตโนมัติทันที'
                          : 'บัญชีของคุณไม่มีสิทธิ์สร้างจุดจัดเก็บ กรุณาแจ้งผู้ดูแลคลังเพิ่มสถานที่เก็บเหล่านี้ก่อนนำเข้า'}
                      </p>
                    </div>
                    {canManageCategories && (
                      <button
                        type="button"
                        disabled={importing || creatingWarehouses}
                        onClick={() => void handleCreateMissingWarehousesNow()}
                        className="ks-btn-primary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                      >
                        {creatingWarehouses ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Plus size={13} />
                        )}
                        {creatingWarehouses
                          ? 'กำลังสร้าง...'
                          : `สร้างสถานที่เก็บทันที (+${parseResult.missingWarehouses.length})`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Summary & Preview Table */}
            {parseResult && parseResult.ok && (
              <>
                {/* Summary KPI Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                    <div className="text-[11px] text-(--text-secondary)">เพิ่มใหม่</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono-num text-(--pastel-sage-text)">
                      {formatNumber(parseResult.summary.createCount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                    <div className="text-[11px] text-(--text-secondary)">อัพเดทเดิม</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono-num text-(--pastel-slate-text)">
                      {formatNumber(parseResult.summary.updateCount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                    <div className="text-[11px] text-(--text-secondary)">อัพเดทสต็อก</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono-num text-(--pastel-sage-text)">
                      {formatNumber(parseResult.summary.stockUpdateCount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                    <div className="text-[11px] text-(--text-secondary)">เหมือนเดิม</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono-num text-(--text-primary)">
                      {formatNumber(parseResult.summary.unchangedCount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                    <div className="text-[11px] text-(--text-secondary)">รวมรหัสซ้ำ</div>
                    <div className="mt-0.5 text-lg font-semibold font-mono-num text-(--pastel-ochre-text)">
                      {formatNumber(parseResult.summary.duplicateMergedCount)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                    <div className="text-[11px] text-(--text-secondary)">แถวผิดพลาด</div>
                    <div
                      className={`mt-0.5 text-lg font-semibold font-mono-num ${
                        parseResult.summary.errorCount > 0
                          ? 'text-(--pastel-rose-text)'
                          : 'text-(--text-muted)'
                      }`}
                    >
                      {formatNumber(parseResult.summary.errorCount)}
                    </div>
                  </div>
                </div>

                {/* Options row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-4 flex-wrap">
                    <Tooltip
                      content={
                        canManageSuppliers
                          ? 'หากพบชื่อบริษัทจำหน่ายที่ยังไม่มีในระบบ จะสร้างรายการซัพพลายเออร์ใหม่ให้อัตโนมัติ'
                          : 'บัญชีของคุณไม่มีสิทธิ์จัดการซัพพลายเออร์'
                      }
                    >
                      <label
                        className={`inline-flex items-center gap-2 select-none ${
                          canManageSuppliers && !importing
                            ? 'cursor-pointer'
                            : 'opacity-60 cursor-not-allowed'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={canManageSuppliers && autoCreateSuppliers}
                          disabled={!canManageSuppliers || importing}
                          onChange={(e) => {
                            setAutoCreateSuppliers(e.target.checked);
                            setPreviewPage(1);
                          }}
                          className="rounded border-(--border-strong)"
                        />
                        <span className="text-(--text-primary)">
                          สร้างซัพพลายเออร์ใหม่อัตโนมัติ
                          {canManageSuppliers &&
                            autoCreateSuppliers &&
                            parseResult.summary.newSuppliersCount > 0 && (
                              <span className="ml-1.5 ks-badge ks-badge-info">
                                +{formatNumber(parseResult.summary.newSuppliersCount)}
                              </span>
                            )}
                        </span>
                      </label>
                    </Tooltip>

                    {warehouseColIndex !== null && (
                      <label
                        className={`inline-flex items-center gap-2 select-none ${
                          canManageCategories && !importing
                            ? 'cursor-pointer'
                            : 'opacity-60 cursor-not-allowed'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={canManageCategories && autoCreateWarehouses}
                          disabled={!canManageCategories || importing}
                          onChange={(e) => {
                            setAutoCreateWarehouses(e.target.checked);
                            setPreviewPage(1);
                          }}
                          className="rounded border-(--border-strong)"
                        />
                        <span className="text-(--text-primary)">
                          สร้างจุดจัดเก็บใหม่อัตโนมัติ
                          {canManageCategories &&
                            autoCreateWarehouses &&
                            parseResult.summary.newWarehousesCount > 0 && (
                              <span className="ml-1.5 ks-badge ks-badge-info">
                                +{formatNumber(parseResult.summary.newWarehousesCount)}
                              </span>
                            )}
                        </span>
                      </label>
                    )}
                  </div>

                  <div className="text-[11px] text-(--text-muted)">
                    อ่าน {formatNumber(parseResult.summary.uniqueSkuCount)} SKU ไม่ซ้ำ
                    {parseResult.summary.skippedBlankCount > 0 && (
                      <> · ข้ามแถวว่าง {formatNumber(parseResult.summary.skippedBlankCount)} แถว</>
                    )}
                  </div>
                </div>

                {/* Filter tabs */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      {
                        id: 'all',
                        label: `ทั้งหมด (${formatNumber(parseResult.items.length)})`,
                        show: true,
                      },
                      {
                        id: 'create',
                        label: `เพิ่มใหม่ (${formatNumber(parseResult.summary.createCount)})`,
                        show: parseResult.summary.createCount > 0,
                      },
                      {
                        id: 'update',
                        label: `อัพเดท (${formatNumber(parseResult.summary.updateCount)})`,
                        show: parseResult.summary.updateCount > 0,
                      },
                      {
                        id: 'unchanged',
                        label: `เหมือนเดิม (${formatNumber(parseResult.summary.unchangedCount)})`,
                        show: parseResult.summary.unchangedCount > 0,
                      },
                      {
                        id: 'errors',
                        label: `ผิดพลาด (${formatNumber(parseResult.summary.errorCount)})`,
                        show: parseResult.summary.errorCount > 0,
                      },
                    ] as Array<{ id: PreviewFilterTab; label: string; show: boolean }>
                  )
                    .filter((t) => t.show)
                    .map((tab) => {
                      const active = filterTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setFilterTab(tab.id);
                            setPreviewPage(1);
                          }}
                          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                            active
                              ? 'bg-(--text-primary) text-(--text-inverse)'
                              : 'bg-(--bg-subtle) text-(--text-secondary) hover:bg-(--bg-hover)'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                </div>

                {/* Preview Table */}
                {activeListCount === 0 ? (
                  <EmptyState
                    variant={parseResult.items.length === 0 ? 'empty' : 'no-results'}
                    title={
                      parseResult.items.length === 0
                        ? 'ยังไม่มีรายการสินค้าที่พร้อมนำเข้าในชีตนี้'
                        : 'ไม่พบรายการในกลุ่มที่เลือก'
                    }
                    description={
                      parseResult.items.length === 0
                        ? 'ตรวจสอบให้แน่ใจว่ามีข้อมูลในคอลัมน์ "รหัสสินค้า" และ "ชื่อสินค้า(เต็ม)"'
                        : 'ลองสลับดูแท็บสถานะอื่น'
                    }
                  />
                ) : filterTab === 'errors' ? (
                  <div className="rounded-lg border border-(--border-hairline) overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-(--bg-subtle) text-(--text-secondary) border-b border-(--border-hairline)">
                        <tr>
                          <th className="px-3 py-2 font-medium w-20">แถวที่</th>
                          <th className="px-3 py-2 font-medium w-32">รหัสสินค้า</th>
                          <th className="px-3 py-2 font-medium">ชื่อสินค้า(เต็ม)</th>
                          <th className="px-3 py-2 font-medium">สาเหตุ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-(--border-hairline)">
                        {pagedErrors.map((err, i) => (
                          <tr key={`${err.rowNumber}-${i}`}>
                            <td className="px-3 py-2 font-mono-num text-(--text-muted)">
                              {err.rowNumber}
                            </td>
                            <td className="px-3 py-2 font-mono-num">{err.sku || '-'}</td>
                            <td className="px-3 py-2 truncate max-w-[220px]">{err.name || '-'}</td>
                            <td className="px-3 py-2 text-(--pastel-rose-text)">{err.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-lg border border-(--border-hairline) overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-(--bg-subtle) text-(--text-secondary) border-b border-(--border-hairline)">
                        <tr>
                          <th className="px-3 py-2 font-medium whitespace-nowrap">สถานะ</th>
                          <th className="px-3 py-2 font-medium whitespace-nowrap">รหัสสินค้า</th>
                          <th className="px-3 py-2 font-medium">ชื่อสินค้า(เต็ม)</th>
                          <th className="px-3 py-2 font-medium whitespace-nowrap">หน่วย / บรรจุ</th>
                          <th className="px-3 py-2 font-medium whitespace-nowrap">สถานที่เก็บ</th>
                          {showStockColumn && (
                            <th className="px-3 py-2 font-medium whitespace-nowrap">
                              สต็อก (เดิม → ใหม่)
                            </th>
                          )}
                          <th className="px-3 py-2 font-medium">บริษัทจำหน่าย</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-(--border-hairline)">
                        {pagedItems.map((item) => (
                          <tr key={item.sku} className="hover:bg-(--bg-subtle)/50">
                            <td className="px-3 py-2 whitespace-nowrap align-top">
                              {item.action === 'create' ? (
                                <span className="ks-badge ks-badge-positive">เพิ่มใหม่</span>
                              ) : item.action === 'update' ? (
                                <span className="ks-badge ks-badge-info">อัพเดท</span>
                              ) : (
                                <span className="ks-badge ks-badge-neutral">เหมือนเดิม</span>
                              )}
                              {item.sourceRows.length > 1 && (
                                <div className="mt-1">
                                  <span className="ks-badge ks-badge-warning text-[10px]">
                                    รวม {item.sourceRows.length} แถว
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono-num whitespace-nowrap align-top text-(--text-primary)">
                              {item.sku}
                            </td>
                            <td className="px-3 py-2 align-top min-w-[170px] max-w-[250px]">
                              <div className="text-(--text-primary) leading-snug break-words">
                                {item.name}
                              </div>
                              {item.action === 'update' && item.changedFields.length > 0 && (
                                <div className="mt-0.5 text-[10.5px] text-(--pastel-slate-text)">
                                  เปลี่ยน: {item.changedFields.join(', ')}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 align-top whitespace-nowrap">
                              <div className="text-(--text-primary)">{item.unit}</div>
                              {item.packSize && (
                                <div className="text-[11px] text-(--text-muted)">
                                  {item.packSize}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 align-top text-(--text-secondary) whitespace-nowrap">
                              <div>{item.binLocation || '-'}</div>
                              {!showStockColumn && warehouseColIndex !== null && item.warehouseName && (
                                <div className="mt-1">
                                  <span
                                    className={`ks-badge text-[10px] ${
                                      item.isNewWarehouse ? 'ks-badge-info' : 'ks-badge-neutral'
                                    }`}
                                  >
                                    {item.warehouseName}
                                    {item.isNewWarehouse ? ' (ใหม่)' : ''}
                                  </span>
                                </div>
                              )}
                            </td>
                            {showStockColumn && (
                              <td className="px-3 py-2 align-top whitespace-nowrap font-mono-num">
                                {item.stockUpdates.length === 0 ? (
                                  <span className="text-(--text-muted)">—</span>
                                ) : (
                                  <div className="space-y-1">
                                    {item.stockUpdates.map((su) => (
                                      <div key={su.warehouseKey} className="text-[11.5px]">
                                        <span className="text-(--text-secondary)">
                                          {su.warehouseLabel}
                                          {su.isNewWarehouse ? ' (ใหม่)' : ''}:
                                        </span>{' '}
                                        {su.previousQty === undefined ? (
                                          <span className="font-semibold text-(--pastel-sage-text)">
                                            {formatNumber(su.newQty)}
                                          </span>
                                        ) : (
                                          <>
                                            <span className="text-(--text-muted)">
                                              {formatNumber(su.previousQty)}
                                            </span>{' '}
                                            <span className="text-(--text-muted)">→</span>{' '}
                                            <span className="font-semibold text-(--text-primary)">
                                              {formatNumber(su.newQty)}
                                            </span>
                                            {su.delta !== undefined && (
                                              <span
                                                className={`ml-1.5 ks-badge text-[10px] ${
                                                  su.delta > 0
                                                    ? 'ks-badge-positive'
                                                    : su.delta < 0
                                                    ? 'ks-badge-danger'
                                                    : 'ks-badge-neutral'
                                                }`}
                                              >
                                                {su.delta > 0
                                                  ? `+${formatNumber(su.delta)}`
                                                  : su.delta < 0
                                                  ? formatNumber(su.delta)
                                                  : 'เท่าเดิม'}
                                              </span>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            )}
                            <td className="px-3 py-2 align-top min-w-[140px] max-w-[200px]">
                              {item.supplierName ? (
                                <div className="text-(--text-secondary) break-words">
                                  {item.supplierName}
                                  {item.isNewSupplier && (
                                    <span className="ml-1 inline-block text-[10px] font-medium text-(--pastel-slate-text)">
                                      (ใหม่)
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-(--text-muted)">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Preview Pagination */}
                {activeListCount > PREVIEW_PAGE_SIZE && (
                  <div className="flex items-center justify-between text-xs text-(--text-secondary)">
                    <span className="font-mono-num">
                      แสดง {formatNumber(pageStart + 1)}–
                      {formatNumber(Math.min(pageStart + PREVIEW_PAGE_SIZE, activeListCount))} จาก{' '}
                      {formatNumber(activeListCount)} รายการ
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                        className="ks-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <ChevronLeft size={13} />
                        ก่อนหน้า
                      </button>
                      <span className="font-mono-num px-1.5">
                        {safePage} / {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setPreviewPage((p) => Math.min(totalPages, p + 1))}
                        className="ks-btn-secondary px-2 py-1 text-xs inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        ถัดไป
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                )}

                {/* Progress bar while importing */}
                {importing && (
                  <div className="rounded-lg border border-(--border-hairline) bg-(--bg-subtle) p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-(--text-primary) inline-flex items-center gap-1.5">
                        <Loader2 size={13} className="animate-spin" />
                        {progressLabel}
                      </span>
                      {progress && (
                        <span className="font-mono-num text-(--text-secondary)">
                          {formatNumber(progress.done)} / {formatNumber(progress.total)} (
                          {progressPercent}%)
                        </span>
                      )}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-(--border-hairline)">
                      <div
                        className="h-full bg-(--text-primary) transition-all duration-200"
                        style={{ width: `${progress ? progressPercent : 12}%` }}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Footer Actions */}
            <div className="flex justify-end gap-2 pt-3 border-t border-(--border-hairline)">
              <button
                type="button"
                disabled={importing}
                onClick={handleClose}
                className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={importing || actionableCount === 0}
                onClick={handleConfirmImport}
                className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {importing && <Loader2 size={13} className="animate-spin" />}
                {importing
                  ? 'กำลังนำเข้า...'
                  : `ยืนยันนำเข้า (${formatNumber(actionableCount)} รายการ)`}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
