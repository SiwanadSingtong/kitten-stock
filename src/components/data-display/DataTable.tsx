import { Loader2 } from 'lucide-react';
import React from 'react';

interface DataTableProps {
  headers: Array<{ label: string; align?: 'left' | 'right' }>;
  /** ช่องนำหน้าสุดในแถวหัวตาราง (เช่น checkbox เลือกทั้งหมด) */
  headerLeading?: React.ReactNode;
  children?: React.ReactNode;
  /** แสดงสถานะโหลดเต็มรูปแบบด้วย skeleton rows (สำหรับตอนเปิดหน้าหรือยังไม่มีข้อมูล) */
  loading?: boolean;
  /** แสดงแถบสถานะโหลดด้านบนโดยยังคงแถวข้อมูลเดิมไว้ (สำหรับตอนค้นหา/กรอง/ซิงก์) */
  isRefreshing?: boolean;
  /** ข้อความแสดงขณะกำลังโหลด */
  loadingMessage?: string;
  /** จำนวนแถว skeleton เมื่อ loading = true */
  skeletonRows?: number;
}

const SKELETON_WIDTHS = ['w-3/4', 'w-2/3', 'w-1/2', 'w-4/5', 'w-3/5'];

export const DataTable: React.FC<DataTableProps> = ({
  headers,
  headerLeading,
  children,
  loading = false,
  isRefreshing = false,
  loadingMessage = 'กำลังโหลดข้อมูล...',
  skeletonRows = 6,
}) => {
  return (
    <div
      className="hidden md:block ks-card overflow-hidden"
      aria-busy={loading || isRefreshing}
    >
      {(loading || isRefreshing) && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-2 border-b border-(--border-hairline) bg-(--bg-subtle)/70 px-4 py-2 text-xs text-(--text-secondary)"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Loader2 size={13} className="animate-spin text-(--text-primary)" aria-hidden="true" />
            {loadingMessage}
          </span>
          {isRefreshing && !loading && (
            <span className="text-[11px] text-(--text-muted)">กำลังอัปเดตผลลัพธ์...</span>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-(--border-hairline) bg-(--bg-subtle) text-[11px] uppercase tracking-wider text-(--text-muted)">
              {headerLeading !== undefined && (
                <th className="w-10 pl-4 pr-1 py-2.5 align-middle">{headerLeading}</th>
              )}
              {headers.map((col, idx) => (
                <th
                  key={col.label}
                  className={`py-2.5 font-semibold whitespace-nowrap ${
                    (idx === 0 && headerLeading === undefined) || idx === headers.length - 1
                      ? 'px-4'
                      : 'px-3'
                  } ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody
            className={`divide-y divide-(--border-hairline) text-sm transition-opacity duration-150 ${
              isRefreshing && !loading ? 'opacity-70' : 'opacity-100'
            }`}
          >
            {loading
              ? Array.from({ length: skeletonRows }).map((_, rowIdx) => (
                  <tr key={`skeleton-${rowIdx}`} className="animate-pulse">
                    {headerLeading !== undefined && (
                      <td className="w-10 pl-4 pr-1 py-3.5 align-middle">
                        <div className="h-4 w-4 rounded bg-(--bg-subtle) border border-(--border-hairline)/60" />
                      </td>
                    )}
                    {headers.map((col, colIdx) => {
                      const widthClass =
                        SKELETON_WIDTHS[(rowIdx + colIdx) % SKELETON_WIDTHS.length];
                      const padClass =
                        (colIdx === 0 && headerLeading === undefined) ||
                        colIdx === headers.length - 1
                          ? 'px-4'
                          : 'px-3';
                      return (
                        <td
                          key={`skeleton-${rowIdx}-${col.label}`}
                          className={`${padClass} py-3.5 ${
                            col.align === 'right' ? 'text-right' : 'text-left'
                          }`}
                        >
                          <div
                            className={`h-3.5 rounded bg-(--bg-subtle) border border-(--border-hairline)/60 ${widthClass} ${
                              col.align === 'right' ? 'ml-auto' : ''
                            }`}
                          />
                          {colIdx === 0 && (
                            <div className="mt-1.5 h-2.5 w-1/3 rounded bg-(--bg-subtle)" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              : children}
          </tbody>
        </table>
      </div>
    </div>
  );
};
