'use client';

import { CheckCircle2, Inbox, SearchX } from 'lucide-react';
import React from 'react';
import { cn } from '@/lib/utils';

export type EmptyStateVariant = 'empty' | 'no-results' | 'healthy';

export interface EmptyStateProps {
  /**
   * - `empty`: ยังไม่มีข้อมูลในระบบ (ไม่ได้ค้นหา/กรอง)
   * - `no-results`: มีการค้นหาหรือกรองข้อมูลแล้วไม่พบรายการที่ตรงเงื่อนไข
   * - `healthy`: มีข้อมูลในระบบแล้ว แต่ไม่มีรายการแจ้งเตือน/ผิดปกติ
   */
  variant?: EmptyStateVariant;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  /** ใช้รูปแบบกะทัดรัดสำหรับวางภายในการ์ด/วิดเจ็ตย่อย */
  compact?: boolean;
  /** ใช้กรอบการ์ด `.ks-card` (ค่าเริ่มต้น true เมื่อไม่ได้เป็น compact) */
  bordered?: boolean;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  variant = 'empty',
  title,
  description,
  icon,
  action,
  compact = false,
  bordered,
  className,
}) => {
  const useCard = bordered ?? !compact;

  const defaultIcon =
    variant === 'no-results' ? (
      <SearchX size={compact ? 18 : 22} />
    ) : variant === 'healthy' ? (
      <CheckCircle2 size={compact ? 18 : 22} />
    ) : (
      <Inbox size={compact ? 18 : 22} />
    );

  const iconToneClass =
    variant === 'healthy'
      ? 'bg-(--pastel-sage-bg) text-(--pastel-sage-text)'
      : 'bg-(--bg-subtle) text-(--text-muted)';

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        useCard
          ? 'ks-card px-6 py-10'
          : 'rounded-lg border border-dashed border-(--border-hairline) px-4 py-6',
        className
      )}
    >
      <div
        className={cn(
          'inline-flex items-center justify-center rounded-full mb-2.5',
          compact ? 'w-9 h-9' : 'w-11 h-11',
          iconToneClass
        )}
        aria-hidden="true"
      >
        {icon ?? defaultIcon}
      </div>
      <p className={cn('font-medium text-(--text-primary)', compact ? 'text-xs' : 'text-sm')}>
        {title}
      </p>
      {description && (
        <p
          className={cn(
            'text-(--text-muted) mt-1 max-w-md',
            compact ? 'text-[11px]' : 'text-xs'
          )}
        >
          {description}
        </p>
      )}
      {action && <div className={cn(compact ? 'mt-3' : 'mt-4')}>{action}</div>}
    </div>
  );
};
