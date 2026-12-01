import React from 'react';

interface DataTableProps {
  headers: Array<{ label: string; align?: 'left' | 'right' }>;
  children: React.ReactNode;
}

export const DataTable: React.FC<DataTableProps> = ({ headers, children }) => {
  return (
    <div className="hidden md:block ks-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              {headers.map((col, idx) => (
                <th
                  key={col.label}
                  className={`py-2.5 font-semibold whitespace-nowrap ${
                    idx === 0 || idx === headers.length - 1 ? 'px-4' : 'px-3'
                  } ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)] text-sm">
            {children}
          </tbody>
        </table>
      </div>
    </div>
  );
};
