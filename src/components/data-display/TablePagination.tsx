'use client';

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import React, { useMemo } from 'react';
import { formatNumber } from '@/lib/format';
import { TABLE_PAGE_SIZE_OPTIONS } from '@/lib/inventorySearchApi';

interface TablePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  pageSizeOptions?: readonly number[];
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  isLoading?: boolean;
  itemLabel?: string;
}

function buildPageNumbers(current: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(totalPages - 1, current + 1);

  if (left > 2) pages.push('ellipsis');
  for (let i = left; i <= right; i++) pages.push(i);
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export const TablePagination: React.FC<TablePaginationProps> = ({
  page,
  pageSize,
  total,
  pageSizeOptions = TABLE_PAGE_SIZE_OPTIONS,
  onPageChange,
  onPageSizeChange,
  isLoading = false,
  itemLabel = 'รายการ',
}) => {
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  const safePage = total === 0 ? 1 : Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, total);

  const pageNumbers = useMemo(
    () => buildPageNumbers(safePage, totalPages),
    [safePage, totalPages]
  );

  if (total <= 0) return null;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs text-(--text-secondary)">
      {/* Range summary & page size selector */}
      <div className="flex items-center justify-between sm:justify-start gap-3 flex-wrap">
        <span className="font-mono-num">
          แสดง <strong className="font-medium text-(--text-primary)">{formatNumber(start)}–{formatNumber(end)}</strong> จาก{' '}
          <strong className="font-medium text-(--text-primary)">{formatNumber(total)}</strong> {itemLabel}
        </span>

        <label className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="text-(--text-muted)">หน้าละ</span>
          <select
            value={pageSize}
            disabled={isLoading}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="จำนวนรายการต่อหน้า"
            className="ks-input py-1 px-2 text-xs font-mono-num w-auto min-w-[68px] disabled:opacity-50"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          <span className="text-(--text-muted)">{itemLabel}</span>
        </label>
      </div>

      {/* Page navigation controls */}
      <div className="flex items-center justify-center sm:justify-end gap-1">
        <button
          type="button"
          disabled={isLoading || safePage <= 1}
          onClick={() => onPageChange(1)}
          aria-label="หน้าแรก"
          className="ks-btn-secondary h-8 w-8 inline-flex items-center justify-center disabled:opacity-40"
        >
          <ChevronsLeft size={14} />
        </button>
        <button
          type="button"
          disabled={isLoading || safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="หน้าก่อนหน้า"
          className="ks-btn-secondary h-8 px-2.5 inline-flex items-center gap-1 disabled:opacity-40"
        >
          <ChevronLeft size={14} />
          <span className="hidden sm:inline">ก่อนหน้า</span>
        </button>

        {/* Numbered buttons on sm+ */}
        <div className="hidden sm:flex items-center gap-1">
          {pageNumbers.map((entry, idx) =>
            entry === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                className="px-1.5 text-(--text-muted) select-none"
                aria-hidden="true"
              >
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                disabled={isLoading}
                onClick={() => onPageChange(entry)}
                aria-current={entry === safePage ? 'page' : undefined}
                className={`h-8 min-w-8 px-2 rounded-md text-xs font-mono-num font-medium transition-colors disabled:opacity-50 ${
                  entry === safePage
                    ? 'bg-(--text-primary) text-(--text-inverse)'
                    : 'border border-(--border-hairline) bg-(--bg-surface) text-(--text-secondary) hover:bg-(--bg-subtle) hover:text-(--text-primary)'
                }`}
              >
                {entry}
              </button>
            )
          )}
        </div>

        {/* Compact indicator on mobile */}
        <span className="sm:hidden font-mono-num px-2 text-(--text-primary)">
          {safePage} / {totalPages}
        </span>

        <button
          type="button"
          disabled={isLoading || safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="หน้าถัดไป"
          className="ks-btn-secondary h-8 px-2.5 inline-flex items-center gap-1 disabled:opacity-40"
        >
          <span className="hidden sm:inline">ถัดไป</span>
          <ChevronRight size={14} />
        </button>
        <button
          type="button"
          disabled={isLoading || safePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          aria-label="หน้าสุดท้าย"
          className="ks-btn-secondary h-8 w-8 inline-flex items-center justify-center disabled:opacity-40"
        >
          <ChevronsRight size={14} />
        </button>
      </div>
    </div>
  );
};
