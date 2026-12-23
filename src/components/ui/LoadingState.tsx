import { Loader2 } from 'lucide-react';
import React from 'react';
import { cn } from '@/lib/utils';

interface LoadingNoticeProps {
  message?: string;
  className?: string;
}

export const LoadingNotice: React.FC<LoadingNoticeProps> = ({
  message = 'กำลังโหลดข้อมูล...',
  className,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-2 rounded-full border border-(--border-hairline) bg-(--bg-subtle) px-3 py-1 text-xs font-medium text-(--text-secondary)',
        className
      )}
    >
      <Loader2 size={13} className="animate-spin text-(--text-primary)" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
};

interface CardGridSkeletonProps {
  count?: number;
  columnsClass?: string;
  message?: string;
  /** แสดงเฉพาะบนหน้าจอขนาดเล็ก (สำหรับ viewMode === 'table' ที่ desktop แสดง DataTable skeleton อยู่แล้ว) */
  mobileOnly?: boolean;
  className?: string;
}

export const CardGridSkeleton: React.FC<CardGridSkeletonProps> = ({
  count = 6,
  columnsClass = 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5',
  message = 'กำลังโหลดข้อมูล...',
  mobileOnly = false,
  className,
}) => {
  return (
    <div
      className={cn(mobileOnly ? 'md:hidden space-y-3' : 'space-y-3', className)}
      aria-busy="true"
    >
      <div className="flex items-center justify-center md:justify-start">
        <LoadingNotice message={message} />
      </div>
      <div className={cn('grid', columnsClass)}>
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={`card-skeleton-${idx}`}
            className="ks-card p-4 space-y-3 animate-pulse"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="h-3 w-20 rounded bg-(--bg-subtle)" />
              <div className="h-4 w-16 rounded-full bg-(--bg-subtle)" />
            </div>
            <div className="space-y-1.5">
              <div className="h-4 w-4/5 rounded bg-(--bg-subtle)" />
              <div className="h-3 w-1/2 rounded bg-(--bg-subtle)" />
            </div>
            <div className="pt-3 border-t border-(--border-hairline) flex items-center justify-between gap-2">
              <div className="h-5 w-24 rounded bg-(--bg-subtle)" />
              <div className="h-6 w-16 rounded bg-(--bg-subtle)" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
