'use client';

import { AlertTriangle, Trash2, X } from 'lucide-react';
import React, { useEffect } from 'react';

export interface DeleteDialogPayload<T = unknown> {
  id: string;
  name: string;
  entityLabel?: string;
  title?: string;
  description?: string;
  warning?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  data?: T;
}

interface DeleteDialogProps<T = unknown> {
  open: boolean;
  payload: DeleteDialogPayload<T> | null;
  onClose: () => void;
  onConfirm: (payload: DeleteDialogPayload<T>) => void | Promise<void>;
  loading?: boolean;
}

export function DeleteDialog<T = unknown>({
  open,
  payload,
  onClose,
  onConfirm,
  loading = false,
}: DeleteDialogProps<T>) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, loading, onClose]);

  if (!open || !payload) return null;

  const entity = payload.entityLabel || 'รายการ';
  const title = payload.title || `ยืนยันการลบ${entity}`;
  const confirmLabel = payload.confirmLabel || `ลบ${entity}`;
  const cancelLabel = payload.cancelLabel || 'ยกเลิก';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ks-delete-dialog-title"
      aria-describedby="ks-delete-dialog-desc"
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity"
        onClick={() => {
          if (!loading) onClose();
        }}
      />

      <div className="relative z-10 w-full sm:max-w-md rounded-t-2xl sm:rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] pb-safe shadow-xl animate-ks-enter">
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <span className="h-1 w-9 rounded-full bg-[var(--border-strong)]" />
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                style={{
                  backgroundColor: 'var(--pastel-rose-bg)',
                  color: 'var(--pastel-rose-text)',
                }}
              >
                <Trash2 size={18} />
              </div>
              <div className="min-w-0">
                <h2
                  id="ks-delete-dialog-title"
                  className="text-base font-semibold tracking-tight text-[var(--text-primary)]"
                >
                  {title}
                </h2>
                <p
                  id="ks-delete-dialog-desc"
                  className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]"
                >
                  {payload.description || (
                    <>
                      คุณต้องการลบ{entity}{' '}
                      <span className="font-semibold text-[var(--text-primary)]">
                        &ldquo;{payload.name}&rdquo;
                      </span>{' '}
                      ใช่หรือไม่?
                    </>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              aria-label="ปิดหน้าต่าง"
              className="ks-btn-ghost flex h-8 w-8 shrink-0 items-center justify-center"
            >
              <X size={16} />
            </button>
          </div>

          {payload.warning && (
            <div
              className="flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs"
              style={{
                backgroundColor: 'var(--pastel-rose-bg)',
                color: 'var(--pastel-rose-text)',
              }}
            >
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>{payload.warning}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="ks-btn-secondary px-4 py-2 text-xs"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void onConfirm(payload)}
              className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bar-rose)',
                color: '#ffffff',
              }}
            >
              <Trash2 size={14} />
              {loading ? 'กำลังดำเนินการ...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
