'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: TooltipSide;
  disabled?: boolean;
  className?: string;
}

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  side = 'top',
  disabled = false,
  className = 'inline-flex',
}) => {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 8;

    if (side === 'top') {
      setCoords({ top: rect.top - gap, left: rect.left + rect.width / 2 });
    } else if (side === 'bottom') {
      setCoords({ top: rect.bottom + gap, left: rect.left + rect.width / 2 });
    } else if (side === 'left') {
      setCoords({ top: rect.top + rect.height / 2, left: rect.left - gap });
    } else {
      setCoords({ top: rect.top + rect.height / 2, left: rect.right + gap });
    }
  }, [side]);

  const handleOpen = useCallback(() => {
    if (disabled || !content) return;
    updatePosition();
    setOpen(true);
  }, [disabled, content, updatePosition]);

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open, updatePosition]);

  const transformClass =
    side === 'top'
      ? '-translate-x-1/2 -translate-y-full'
      : side === 'bottom'
        ? '-translate-x-1/2'
        : side === 'left'
          ? '-translate-x-full -translate-y-1/2'
          : '-translate-y-1/2';

  return (
    <>
      <span
        ref={triggerRef}
        className={className}
        onMouseEnter={handleOpen}
        onMouseLeave={handleClose}
        onFocus={handleOpen}
        onBlur={handleClose}
      >
        {children}
      </span>

      {open &&
        !disabled &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            role="tooltip"
            style={{ top: coords.top, left: coords.left }}
            className={`pointer-events-none fixed z-[70] ${transformClass} max-w-[260px] rounded-md border border-[var(--border-strong)] bg-[var(--text-primary)] px-2.5 py-1 text-[11px] font-medium leading-snug text-[var(--text-inverse)] shadow-md whitespace-nowrap`}
          >
            {content}
          </span>,
          document.body
        )}
    </>
  );
};
