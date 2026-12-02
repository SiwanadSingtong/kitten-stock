'use client';

import { ArrowLeft, KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React from 'react';
import { JoinByCodePanel } from '@/components/modals/JoinByCodePanel';

export const JoinInventoryView: React.FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = searchParams.get('code') || '';

  return (
    <div className="max-w-lg mx-auto py-4 space-y-5 animate-ks-enter">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg border border-(--border-hairline) bg-(--bg-subtle) flex items-center justify-center text-(--text-primary)">
            <KeyRound size={17} />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">เข้าร่วมคลังด้วยโค้ดเชิญ</h1>
            <p className="text-xs text-(--text-muted)">
              ตรวจสอบชื่อคลังและสิทธิ์ที่จะได้รับก่อนยืนยันเข้าร่วม
            </p>
          </div>
        </div>
        <Link href="/" className="ks-btn-ghost px-2.5 py-1.5 text-xs inline-flex items-center gap-1">
          <ArrowLeft size={13} />
          หน้าหลัก
        </Link>
      </div>

      <div className="ks-card p-5">
        <JoinByCodePanel
          initialCode={code}
          autoPreviewOnMount={Boolean(code.trim())}
          onCancel={() => router.push('/')}
          onJoined={() => router.push('/')}
        />
      </div>
    </div>
  );
};
