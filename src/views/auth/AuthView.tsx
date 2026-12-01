'use client';

import { ArrowRight, LogIn, Moon, Sun, UserPlus } from 'lucide-react';
import React, { useState } from 'react';
import { FieldError } from '@/components/ui/FieldError';
import { useInventory } from '@/context/InventoryContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { type FieldErrors, loginSchema, signupSchema, validateWithSchema } from '@/schemas';

export const AuthView: React.FC = () => {
  const { signIn, signUp, enterLocalGuestMode, theme, toggleTheme } = useInventory();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});

    if (mode === 'login') {
      const check = validateWithSchema(loginSchema, { username, password });
      if (!check.ok) {
        setFieldErrors(check.fieldErrors);
        return;
      }
      setSubmitting(true);
      const res = await signIn(check.data.username, check.data.password);
      setSubmitting(false);
      if (!res.ok) setErrorMsg(res.error || 'เข้าสู่ระบบไม่สำเร็จ');
    } else {
      const check = validateWithSchema(signupSchema, { username, password, confirmPassword });
      if (!check.ok) {
        setFieldErrors(check.fieldErrors);
        return;
      }
      setSubmitting(true);
      const res = await signUp(check.data.username, check.data.password);
      setSubmitting(false);
      if (!res.ok) setErrorMsg(res.error || 'สมัครสมาชิกไม่สำเร็จ');
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="w-full max-w-md space-y-5 animate-ks-enter">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-[8px] bg-[var(--text-primary)] text-[var(--text-inverse)] flex items-center justify-center font-editorial text-xl">
              K
            </div>
            <div>
              <div className="font-editorial text-2xl leading-none">KITTEN</div>
              <div className="text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                Stock &amp; Inventory
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="สลับโหมดสี"
            className="ks-btn-secondary p-2"
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>

        <div className="ks-card p-6 space-y-5">
          <div className="flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
                setFieldErrors({});
              }}
              className={`flex-1 py-1.5 rounded-[5px] transition-colors ${
                mode === 'login'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs font-semibold'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              เข้าสู่ระบบ
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
                setFieldErrors({});
              }}
              className={`flex-1 py-1.5 rounded-[5px] transition-colors ${
                mode === 'signup'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs font-semibold'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              สมัครสมาชิก
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Username หรืออีเมล
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="เช่น kitten_owner"
                className="ks-input"
              />
              <FieldError message={fieldErrors.username} />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                รหัสผ่าน
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="ks-input"
              />
              <FieldError message={fieldErrors.password} />
            </div>

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  ยืนยันรหัสผ่าน
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="ks-input"
                />
                <FieldError message={fieldErrors.confirmPassword} />
              </div>
            )}

            {errorMsg && (
              <div className="rounded-md bg-[var(--pastel-rose-bg)] text-[var(--pastel-rose-text)] px-3 py-2 text-xs">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="ks-btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2"
            >
              {mode === 'login' ? <LogIn size={15} /> : <UserPlus size={15} />}
              {submitting
                ? 'กำลังดำเนินการ...'
                : mode === 'login'
                ? 'เข้าสู่ระบบคลังสินค้า'
                : 'สร้างบัญชีใหม่'}
            </button>
          </form>

          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2">
            <button
              type="button"
              onClick={enterLocalGuestMode}
              className="ks-btn-secondary w-full py-2 text-xs inline-flex items-center justify-center gap-1.5"
            >
              เข้าใช้งานโหมด Local Demo ทันที
              <ArrowRight size={13} />
            </button>
            {!isSupabaseConfigured && (
              <p className="text-[11px] text-center text-[var(--text-muted)]">
                ยังไม่ได้ตั้งค่า Supabase ในไฟล์ .env — ระบบพร้อมทำงานในโหมด Local Demo
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
