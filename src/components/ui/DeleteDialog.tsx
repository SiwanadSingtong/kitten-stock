'use client';

import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import React from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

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
  if (!payload) return null;

  const entity = payload.entityLabel || 'รายการ';
  const title = payload.title || `ยืนยันการลบ${entity}`;
  const confirmLabel = payload.confirmLabel || `ลบ${entity}`;
  const cancelLabel = payload.cancelLabel || 'ยกเลิก';

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !loading) onClose();
      }}
    >
      <AlertDialogContent>
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor: 'var(--pastel-rose-bg)',
                color: 'var(--pastel-rose-text)',
              }}
            >
              <Trash2 size={18} />
            </div>
            <div className="min-w-0 space-y-1">
              <AlertDialogTitle>{title}</AlertDialogTitle>
              <AlertDialogDescription>
                {payload.description || (
                  <>
                    คุณต้องการลบ{entity}{' '}
                    <span className="font-semibold text-(--text-primary)">
                      &ldquo;{payload.name}&rdquo;
                    </span>{' '}
                    ใช่หรือไม่?
                  </>
                )}
              </AlertDialogDescription>
            </div>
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

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-(--border-hairline)">
            <AlertDialogCancel asChild>
              <button
                type="button"
                disabled={loading}
                className="ks-btn-secondary px-4 py-2 text-xs"
              >
                {cancelLabel}
              </button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <button
                type="button"
                disabled={loading}
                onClick={(e) => {
                  e.preventDefault();
                  void onConfirm(payload);
                }}
                className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bar-rose)',
                  color: '#ffffff',
                }}
              >
                {loading ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                {loading ? 'กำลังดำเนินการ...' : confirmLabel}
              </button>
            </AlertDialogAction>
          </div>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
