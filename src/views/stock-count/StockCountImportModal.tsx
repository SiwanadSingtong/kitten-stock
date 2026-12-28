'use client';

import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  FileSpreadsheet,
  Info,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { useInventory } from '@/context/InventoryContext';
import { formatNumber } from '@/lib/format';
import {
  inspectStockCountExcelSheet,
  parseStockCountClipboard,
  parseStockCountExcelRows,
  readStockCountExcelWorkbook,
  STOCK_COUNT_CLIPBOARD_FORMAT,
  type StockCountImportResult,
  type StockCountImportSource,
  type StockCountParsedSheet,
} from '@/lib/stockCountImport';

interface StockCountImportModalProps {
  open: boolean;
  onClose: () => void;
  selectedWarehouseId: string;
  selectedWarehouseName?: string;
  selectedSupplierId: string;
  onApplyCounts: (
    entries: Array<{ productId: string; countedQty: number }>,
    options: { replaceExisting: boolean; source: StockCountImportSource }
  ) => void;
}

type PreviewTab = 'matched' | 'unmatched' | 'errors';

const PREVIEW_PAGE_SIZE = 20;

export const StockCountImportModal: React.FC<StockCountImportModalProps> = ({
  open,
  onClose,
  selectedWarehouseId,
  selectedWarehouseName,
  selectedSupplierId,
  onApplyCounts,
}) => {
  const { products, warehouseStocks, showToast } = useInventory();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [sourceTab, setSourceTab] = useState<StockCountImportSource>('clipboard');
  const [replaceExisting, setReplaceExisting] = useState(false);

  // Clipboard state
  const [clipboardText, setClipboardText] = useState('');
  const [readingClipboard, setReadingClipboard] = useState(false);

  // Excel state
  const [fileName, setFileName] = useState('');
  const [sheets, setSheets] = useState<StockCountParsedSheet[]>([]);
  const [activeSheetName, setActiveSheetName] = useState('');
  const [skuColIndex, setSkuColIndex] = useState<number | null>(null);
  const [qtyColIndex, setQtyColIndex] = useState<number | null>(null);
  const [parsingExcel, setParsingExcel] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState('');

  // Shared preview result
  const [result, setResult] = useState<StockCountImportResult | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('matched');
  const [previewPage, setPreviewPage] = useState(1);

  const matchContext = useMemo(
    () => ({
      products,
      warehouseStocks,
      selectedWarehouseId,
      selectedSupplierId,
    }),
    [products, warehouseStocks, selectedWarehouseId, selectedSupplierId]
  );

  const resetExcel = useCallback(() => {
    setFileName('');
    setSheets([]);
    setActiveSheetName('');
    setSkuColIndex(null);
    setQtyColIndex(null);
    setFileError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const resetAll = useCallback(() => {
    setClipboardText('');
    setReplaceExisting(false);
    setResult(null);
    setPreviewTab('matched');
    setPreviewPage(1);
    resetExcel();
  }, [resetExcel]);

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const announceResult = useCallback(
    (res: StockCountImportResult, label: string) => {
      setResult(res);
      setPreviewPage(1);
      if (!res.ok) {
        setPreviewTab(res.errors.length > 0 ? 'errors' : 'matched');
        showToast(res.error, 'error');
        return;
      }
      setPreviewTab('matched');
      if (res.errors.length > 0 || res.unmatched.length > 0) {
        showToast(
          `${label}: จับคู่ได้ ${formatNumber(res.summary.matchedCount)} รายการ (ไม่พบ ${formatNumber(res.summary.unmatchedCount)} / ผิดรูปแบบ ${formatNumber(res.summary.errorCount)})`,
          'warning'
        );
      } else {
        showToast(
          `${label}สำเร็จ: จับคู่ได้ ${formatNumber(res.summary.matchedCount)} รายการ`,
          'success'
        );
      }
    },
    [showToast]
  );

  // Clipboard handlers
  const handleReadFromClipboard = async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard ||
      typeof navigator.clipboard.readText !== 'function'
    ) {
      showToast(
        'เบราว์เซอร์นี้ไม่อนุญาตให้อ่าน Clipboard อัตโนมัติ กรุณากด Ctrl+V ในช่องด้านล่าง',
        'warning'
      );
      textareaRef.current?.focus();
      return;
    }

    setReadingClipboard(true);
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showToast('Clipboard ว่างเปล่า กรุณาคัดลอกข้อมูลตามรูปแบบที่กำหนดก่อน', 'warning');
        return;
      }
      setClipboardText(text);
      const parsed = parseStockCountClipboard(text, matchContext);
      announceResult(parsed, 'อ่านข้อมูลจาก Clipboard');
    } catch {
      showToast(
        'ไม่สามารถเข้าถึง Clipboard อัตโนมัติได้ กรุณากด Ctrl+V ในช่องด้านล่างแทน',
        'warning'
      );
      textareaRef.current?.focus();
    } finally {
      setReadingClipboard(false);
    }
  };

  const handleValidateClipboardText = () => {
    const parsed = parseStockCountClipboard(clipboardText, matchContext);
    announceResult(parsed, 'ตรวจสอบข้อมูลที่วาง');
  };

  // Excel handlers
  const activeSheet = useMemo(
    () => sheets.find((s) => s.name === activeSheetName) || sheets[0] || null,
    [sheets, activeSheetName]
  );

  const excelInspection = useMemo(
    () => (activeSheet ? inspectStockCountExcelSheet(activeSheet.rows) : null),
    [activeSheet]
  );

  const evaluateExcelSheet = useCallback(
    (sheet: StockCountParsedSheet, skuCol: number | null, qtyCol: number | null) => {
      const insp = inspectStockCountExcelSheet(sheet.rows);
      if (!insp) {
        setResult({
          ok: false,
          source: 'excel',
          errorCode: 'INVALID_FORMAT',
          error: 'ไม่พบหัวตารางในชีต Excel ที่เลือก',
          errors: [],
        });
        return;
      }
      if (skuCol === null || qtyCol === null) {
        setResult(null);
        return;
      }
      const parsed = parseStockCountExcelRows(
        sheet.rows,
        { headerRowIndex: insp.headerRowIndex, skuColIndex: skuCol, qtyColIndex: qtyCol },
        matchContext
      );
      setResult(parsed);
      setPreviewPage(1);
      setPreviewTab(parsed.ok ? 'matched' : 'errors');
    },
    [matchContext]
  );

  const processExcelFile = useCallback(
    async (file: File) => {
      setFileError('');
      setResult(null);
      if (!file.name.toLowerCase().endsWith('.xlsx')) {
        const msg = 'รองรับเฉพาะไฟล์ Excel นามสกุล .xlsx เท่านั้น';
        setFileError(msg);
        showToast(msg, 'error');
        return;
      }

      setParsingExcel(true);
      try {
        const wb = await readStockCountExcelWorkbook(file);
        if (wb.sheets.length === 0) {
          const msg = 'ไม่พบชีตข้อมูลในไฟล์ Excel';
          setFileError(msg);
          showToast(msg, 'error');
          return;
        }
        const firstSheet = wb.sheets[0];
        const insp = inspectStockCountExcelSheet(firstSheet.rows);
        setFileName(file.name);
        setSheets(wb.sheets);
        setActiveSheetName(firstSheet.name);
        setSkuColIndex(insp?.defaultSkuColIndex ?? null);
        setQtyColIndex(insp?.defaultQtyColIndex ?? null);
        if (insp && insp.defaultSkuColIndex !== null && insp.defaultQtyColIndex !== null) {
          const parsed = parseStockCountExcelRows(
            firstSheet.rows,
            {
              headerRowIndex: insp.headerRowIndex,
              skuColIndex: insp.defaultSkuColIndex,
              qtyColIndex: insp.defaultQtyColIndex,
            },
            matchContext
          );
          announceResult(parsed, 'อ่านไฟล์ Excel');
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? `ไม่สามารถอ่านไฟล์ Excel ได้: ${err.message}`
            : 'ไม่สามารถอ่านไฟล์ Excel ได้';
        setFileError(msg);
        showToast(msg, 'error');
      } finally {
        setParsingExcel(false);
      }
    },
    [announceResult, matchContext, showToast]
  );

  const handleApply = () => {
    if (!result || !result.ok || result.matched.length === 0) return;
    onApplyCounts(
      result.matched.map((m) => ({ productId: m.productId, countedQty: m.countedQty })),
      { replaceExisting, source: result.source }
    );
    handleClose();
  };

  const activeCount = useMemo(() => {
    if (!result) return 0;
    if (!result.ok) return result.errors.length;
    if (previewTab === 'matched') return result.matched.length;
    if (previewTab === 'unmatched') return result.unmatched.length;
    return result.errors.length;
  }, [result, previewTab]);

  const totalPages = Math.max(1, Math.ceil(activeCount / PREVIEW_PAGE_SIZE));
  const safePage = Math.min(previewPage, totalPages);
  const pageStart = (safePage - 1) * PREVIEW_PAGE_SIZE;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="นำเข้ายอดนับจริง (Excel / Clipboard)"
      subtitle={
        selectedWarehouseName
          ? `จุดจัดเก็บเป้าหมาย: ${selectedWarehouseName}`
          : 'จุดจัดเก็บเป้าหมาย: ยอดรวมทุกจุดจัดเก็บ'
      }
      maxWidthClass="sm:max-w-3xl"
    >
      <div className="space-y-4">
        {/* Source Tabs */}
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-(--bg-subtle) p-1 border border-(--border-hairline)">
          <button
            type="button"
            onClick={() => {
              setSourceTab('clipboard');
              setResult(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors ${
              sourceTab === 'clipboard'
                ? 'bg-(--bg-surface) text-(--text-primary) shadow-xs'
                : 'text-(--text-secondary) hover:text-(--text-primary)'
            }`}
          >
            <ClipboardPaste size={14} />
            นำเข้าจาก Clipboard
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceTab('excel');
              setResult(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors ${
              sourceTab === 'excel'
                ? 'bg-(--bg-surface) text-(--text-primary) shadow-xs'
                : 'text-(--text-secondary) hover:text-(--text-primary)'
            }`}
          >
            <FileSpreadsheet size={14} />
            นำเข้าจาก Excel (.xlsx)
          </button>
        </div>

        {/* Clipboard Tab */}
        {sourceTab === 'clipboard' && (
          <div className="space-y-3">
            {/* Format guide */}
            <div className="rounded-lg border border-(--border-hairline) bg-(--bg-subtle)/50 p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-(--text-primary)">
                <Info size={14} className="text-(--pastel-slate-text) shrink-0" />
                {STOCK_COUNT_CLIPBOARD_FORMAT.title}
              </div>
              <p className="text-[11.5px] text-(--text-secondary)">
                {STOCK_COUNT_CLIPBOARD_FORMAT.description}
              </p>
              <pre className="rounded-md border border-(--border-hairline) bg-(--bg-surface) px-3 py-2 text-[11.5px] font-mono-num text-(--text-primary) overflow-x-auto">
                {STOCK_COUNT_CLIPBOARD_FORMAT.example}
              </pre>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-(--text-muted)">
                {STOCK_COUNT_CLIPBOARD_FORMAT.rules.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                disabled={readingClipboard}
                onClick={() => void handleReadFromClipboard()}
                className="ks-btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {readingClipboard ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ClipboardPaste size={14} />
                )}
                {readingClipboard ? 'กำลังอ่าน Clipboard...' : 'อ่านจาก Clipboard'}
              </button>

              {clipboardText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={handleValidateClipboardText}
                  className="ks-btn-secondary px-3 py-2 text-xs"
                >
                  ตรวจสอบข้อมูลที่วาง
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
                หรือวางข้อมูลด้วยตนเอง (Ctrl+V)
              </label>
              <textarea
                ref={textareaRef}
                rows={4}
                value={clipboardText}
                onChange={(e) => setClipboardText(e.target.value)}
                placeholder={'P-823\t10\nP-1228\t25\nP-1224\t0'}
                className="ks-input font-mono-num text-xs"
              />
            </div>
          </div>
        )}

        {/* Excel Tab */}
        {sourceTab === 'excel' && (
          <div className="space-y-3">
            {!activeSheet ? (
              <>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file && !parsingExcel) void processExcelFile(file);
                  }}
                  onClick={() => !parsingExcel && fileInputRef.current?.click()}
                  className={`rounded-xl border-2 border-dashed p-7 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-(--text-primary) bg-(--bg-subtle)'
                      : 'border-(--border-hairline) bg-(--bg-subtle)/50 hover:border-(--border-strong)'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void processExcelFile(file);
                    }}
                    className="hidden"
                  />
                  <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl bg-(--bg-surface) border border-(--border-hairline)">
                    {parsingExcel ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : (
                      <Upload size={20} />
                    )}
                  </div>
                  <div className="text-sm font-medium text-(--text-primary)">
                    {parsingExcel
                      ? 'กำลังอ่านไฟล์ Excel...'
                      : 'ลากไฟล์ .xlsx มาวาง หรือคลิกเพื่อเลือกไฟล์'}
                  </div>
                  <p className="mt-1 text-[11.5px] text-(--text-secondary)">
                    รองรับการเลือกคอลัมน์รหัสสินค้าและยอดนับจริงเองได้ (พร้อมต่อ preset รูปแบบไฟล์จริงในอนาคต)
                  </p>
                </div>
                {fileError && (
                  <div className="flex items-start gap-2 rounded-lg border border-(--pastel-rose-text)/25 bg-(--pastel-rose-bg) px-3 py-2 text-xs text-(--pastel-rose-text)">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span>{fileError}</span>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-(--border-hairline) bg-(--bg-subtle) px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileSpreadsheet size={15} className="text-(--pastel-sage-text) shrink-0" />
                    <span className="text-xs font-medium truncate">{fileName}</span>
                    {sheets.length > 1 && (
                      <select
                        value={activeSheetName}
                        onChange={(e) => {
                          const nextName = e.target.value;
                          setActiveSheetName(nextName);
                          const nextSheet = sheets.find((s) => s.name === nextName);
                          if (nextSheet) {
                            const insp = inspectStockCountExcelSheet(nextSheet.rows);
                            const nextSku = insp?.defaultSkuColIndex ?? null;
                            const nextQty = insp?.defaultQtyColIndex ?? null;
                            setSkuColIndex(nextSku);
                            setQtyColIndex(nextQty);
                            evaluateExcelSheet(nextSheet, nextSku, nextQty);
                          }
                        }}
                        className="ks-input py-1 px-2 text-xs w-auto max-w-[160px]"
                      >
                        {sheets.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetExcel();
                      setResult(null);
                    }}
                    className="ks-btn-ghost px-2 py-1 text-xs inline-flex items-center gap-1 shrink-0"
                  >
                    <RefreshCw size={12} />
                    เปลี่ยนไฟล์
                  </button>
                </div>

                {excelInspection && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
                        คอลัมน์รหัสสินค้า (SKU)
                      </label>
                      <select
                        value={skuColIndex !== null ? String(skuColIndex) : ''}
                        onChange={(e) => {
                          const nextSku = e.target.value === '' ? null : Number(e.target.value);
                          setSkuColIndex(nextSku);
                          evaluateExcelSheet(activeSheet, nextSku, qtyColIndex);
                        }}
                        className="ks-input py-1.5 text-xs"
                      >
                        <option value="">— เลือกคอลัมน์ —</option>
                        {excelInspection.headers.map((h) => (
                          <option key={h.index} value={String(h.index)}>
                            คอลัมน์ {h.colLetter}: {h.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-(--text-secondary) mb-1">
                        คอลัมน์ยอดนับจริง
                      </label>
                      <select
                        value={qtyColIndex !== null ? String(qtyColIndex) : ''}
                        onChange={(e) => {
                          const nextQty = e.target.value === '' ? null : Number(e.target.value);
                          setQtyColIndex(nextQty);
                          evaluateExcelSheet(activeSheet, skuColIndex, nextQty);
                        }}
                        className="ks-input py-1.5 text-xs"
                      >
                        <option value="">— เลือกคอลัมน์ —</option>
                        {excelInspection.headers.map((h) => (
                          <option key={h.index} value={String(h.index)}>
                            คอลัมน์ {h.colLetter}: {h.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Shared Validation Error Banner */}
        {result && !result.ok && (
          <div className="space-y-2">
            <div className="flex items-start gap-2 rounded-lg border border-(--pastel-rose-text)/25 bg-(--pastel-rose-bg) px-3.5 py-2.5 text-xs text-(--pastel-rose-text)">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{result.error}</span>
            </div>
            {result.errors.length > 0 && (
              <div className="rounded-lg border border-(--border-hairline) overflow-x-auto max-h-40 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-(--bg-subtle) text-(--text-secondary) border-b border-(--border-hairline)">
                    <tr>
                      <th className="px-3 py-1.5 font-medium w-20">บรรทัด</th>
                      <th className="px-3 py-1.5 font-medium">ข้อมูล</th>
                      <th className="px-3 py-1.5 font-medium">สาเหตุ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-hairline)">
                    {result.errors.slice(0, 10).map((err, i) => (
                      <tr key={`${err.lineNumber}-${i}`}>
                        <td className="px-3 py-1.5 font-mono-num text-(--text-muted)">
                          {err.lineNumber}
                        </td>
                        <td className="px-3 py-1.5 font-mono-num truncate max-w-[180px]">
                          {err.rawLine || '-'}
                        </td>
                        <td className="px-3 py-1.5 text-(--pastel-rose-text)">{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Shared Preview */}
        {result && result.ok && (
          <div className="space-y-3 pt-2 border-t border-(--border-hairline)">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                <div className="text-[11px] text-(--text-secondary)">จับคู่ได้</div>
                <div className="mt-0.5 text-lg font-semibold font-mono-num text-(--pastel-sage-text)">
                  {formatNumber(result.summary.matchedCount)}
                </div>
              </div>
              <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                <div className="text-[11px] text-(--text-secondary)">ยอดต่าง</div>
                <div className="mt-0.5 text-lg font-semibold font-mono-num text-(--pastel-slate-text)">
                  {formatNumber(result.summary.changedCount)}
                </div>
              </div>
              <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                <div className="text-[11px] text-(--text-secondary)">ไม่พบ SKU</div>
                <div
                  className={`mt-0.5 text-lg font-semibold font-mono-num ${
                    result.summary.unmatchedCount > 0
                      ? 'text-(--pastel-ochre-text)'
                      : 'text-(--text-muted)'
                  }`}
                >
                  {formatNumber(result.summary.unmatchedCount)}
                </div>
              </div>
              <div className="rounded-lg border border-(--border-hairline) bg-(--bg-surface) px-3 py-2">
                <div className="text-[11px] text-(--text-secondary)">ผิดรูปแบบ</div>
                <div
                  className={`mt-0.5 text-lg font-semibold font-mono-num ${
                    result.summary.errorCount > 0
                      ? 'text-(--pastel-rose-text)'
                      : 'text-(--text-muted)'
                  }`}
                >
                  {formatNumber(result.summary.errorCount)}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewTab('matched');
                    setPreviewPage(1);
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-medium ${
                    previewTab === 'matched'
                      ? 'bg-(--text-primary) text-(--text-inverse)'
                      : 'bg-(--bg-subtle) text-(--text-secondary)'
                  }`}
                >
                  จับคู่ได้ ({formatNumber(result.matched.length)})
                </button>
                {result.unmatched.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTab('unmatched');
                      setPreviewPage(1);
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-medium ${
                      previewTab === 'unmatched'
                        ? 'bg-(--text-primary) text-(--text-inverse)'
                        : 'bg-(--bg-subtle) text-(--text-secondary)'
                    }`}
                  >
                    ไม่พบ SKU ({formatNumber(result.unmatched.length)})
                  </button>
                )}
                {result.errors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTab('errors');
                      setPreviewPage(1);
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-medium ${
                      previewTab === 'errors'
                        ? 'bg-(--text-primary) text-(--text-inverse)'
                        : 'bg-(--bg-subtle) text-(--text-secondary)'
                    }`}
                  >
                    ผิดรูปแบบ ({formatNumber(result.errors.length)})
                  </button>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-(--text-secondary) cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="rounded border-(--border-strong)"
                />
                ล้างค่านับที่กรอกไว้ก่อนหน้า
              </label>
            </div>

            {activeCount === 0 ? (
              <EmptyState
                variant="no-results"
                compact
                title="ไม่พบรายการในกลุ่มนี้"
                description="ลองสลับไปดูแท็บอื่น"
              />
            ) : previewTab === 'matched' ? (
              <div className="rounded-lg border border-(--border-hairline) overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-(--bg-subtle) text-(--text-secondary) border-b border-(--border-hairline)">
                    <tr>
                      <th className="px-3 py-2 font-medium">สินค้า / SKU</th>
                      <th className="px-3 py-2 font-medium text-right">ในระบบ</th>
                      <th className="px-3 py-2 font-medium text-right">นับได้ใหม่</th>
                      <th className="px-3 py-2 font-medium text-right">ผลต่าง</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-hairline)">
                    {result.matched
                      .slice(pageStart, pageStart + PREVIEW_PAGE_SIZE)
                      .map((item) => (
                        <tr key={item.productId} className="hover:bg-(--bg-subtle)/50">
                          <td className="px-3 py-2">
                            <div className="font-medium text-(--text-primary)">
                              {item.productName}
                            </div>
                            <div className="text-[11px] font-mono-num text-(--text-muted)">
                              {item.sku}
                              {item.outsideFilter && (
                                <span className="ml-1.5 text-(--pastel-ochre-text)">
                                  · นอกตัวกรองปัจจุบัน
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-(--text-secondary)">
                            {formatNumber(item.systemQty)} {item.unit}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num font-semibold text-(--text-primary)">
                            {formatNumber(item.countedQty)} {item.unit}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num">
                            {item.variance === 0 ? (
                              <span className="ks-badge ks-badge-neutral">ตรงกัน</span>
                            ) : item.variance > 0 ? (
                              <span className="ks-badge ks-badge-positive">
                                +{formatNumber(item.variance)}
                              </span>
                            ) : (
                              <span className="ks-badge ks-badge-danger">
                                {formatNumber(item.variance)}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : previewTab === 'unmatched' ? (
              <div className="rounded-lg border border-(--border-hairline) overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-(--bg-subtle) text-(--text-secondary) border-b border-(--border-hairline)">
                    <tr>
                      <th className="px-3 py-2 font-medium w-20">บรรทัด</th>
                      <th className="px-3 py-2 font-medium">รหัสสินค้า</th>
                      <th className="px-3 py-2 font-medium text-right">จำนวน</th>
                      <th className="px-3 py-2 font-medium">สาเหตุ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-hairline)">
                    {result.unmatched
                      .slice(pageStart, pageStart + PREVIEW_PAGE_SIZE)
                      .map((u, i) => (
                        <tr key={`${u.sku}-${i}`}>
                          <td className="px-3 py-2 font-mono-num text-(--text-muted)">
                            {u.lineNumber}
                          </td>
                          <td className="px-3 py-2 font-mono-num">{u.sku}</td>
                          <td className="px-3 py-2 text-right font-mono-num">
                            {formatNumber(u.countedQty)}
                          </td>
                          <td className="px-3 py-2 text-(--pastel-ochre-text)">{u.reason}</td>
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
                      <th className="px-3 py-2 font-medium w-20">บรรทัด</th>
                      <th className="px-3 py-2 font-medium">ข้อมูล</th>
                      <th className="px-3 py-2 font-medium">สาเหตุ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-(--border-hairline)">
                    {result.errors
                      .slice(pageStart, pageStart + PREVIEW_PAGE_SIZE)
                      .map((err, i) => (
                        <tr key={`${err.lineNumber}-${i}`}>
                          <td className="px-3 py-2 font-mono-num text-(--text-muted)">
                            {err.lineNumber}
                          </td>
                          <td className="px-3 py-2 font-mono-num truncate max-w-[180px]">
                            {err.rawLine || '-'}
                          </td>
                          <td className="px-3 py-2 text-(--pastel-rose-text)">{err.message}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            {activeCount > PREVIEW_PAGE_SIZE && (
              <div className="flex items-center justify-between text-xs text-(--text-secondary)">
                <span className="font-mono-num">
                  แสดง {formatNumber(pageStart + 1)}–
                  {formatNumber(Math.min(pageStart + PREVIEW_PAGE_SIZE, activeCount))} จาก{' '}
                  {formatNumber(activeCount)} รายการ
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
                  <span className="font-mono-num px-1">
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
          </div>
        )}

        {/* Footer */}
        <div className="flex justify-end gap-2 pt-3 border-t border-(--border-hairline)">
          <button
            type="button"
            onClick={handleClose}
            className="ks-btn-secondary px-3.5 py-2 text-xs"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={!result || !result.ok || result.matched.length === 0}
            onClick={handleApply}
            className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            นำยอดนับลงตาราง (
            {result && result.ok ? formatNumber(result.matched.length) : 0} รายการ)
          </button>
        </div>
      </div>
    </Modal>
  );
};
