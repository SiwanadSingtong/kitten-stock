'use client';

import { ArrowRight, Eye, EyeOff, LogIn, Moon, Sun, UserPlus } from 'lucide-react';
import React, { useState } from 'react';
import { FieldError } from '@/components/ui/FieldError';
import { Tooltip, TooltipProvider } from '@/components/ui/Tooltip';
import { useInventory } from '@/context/InventoryContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import { type FieldErrors, loginSchema, signupSchema, validateWithSchema } from '@/schemas';

export const AuthView: React.FC = () => {
  const { signIn, signUp, enterLocalGuestMode, theme, toggleTheme } = useInventory();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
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
    <TooltipProvider delayDuration={180}>
      <div className="min-h-dvh flex flex-col items-center justify-center bg-(--bg-canvas) px-4 py-10">
      <div className="w-full max-w-md space-y-5 animate-ks-enter">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/icon.svg"
              alt="Kitten Stock"
              width={36}
              height={36}
              className="h-9 w-9 shrink-0"
            />
            <div>
              <div className="font-editorial text-2xl leading-none">KITTEN</div>
              <div className="text-[10.5px] uppercase tracking-[0.14em] text-(--text-muted)">
                Stock &amp; Inventory
              </div>
            </div>
          </div>

          <Tooltip content={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="สลับโหมดสี"
              className="ks-btn-secondary p-2"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </Tooltip>
        </div>

        <div className="ks-card p-6 space-y-5">
          <div className="flex rounded-md border border-(--border-hairline) bg-(--bg-subtle) p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
                setFieldErrors({});
              }}
              className={`flex-1 py-1.5 rounded-[5px] transition-colors ${
                mode === 'login'
                  ? 'bg-(--bg-surface) text-(--text-primary) shadow-xs font-semibold'
                  : 'text-(--text-secondary)'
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
                  ? 'bg-(--bg-surface) text-(--text-primary) shadow-xs font-semibold'
                  : 'text-(--text-secondary)'
              }`}
            >
              สมัครสมาชิก
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-(--text-secondary) mb-1">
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
              <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                รหัสผ่าน
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="ks-input pr-10"
                />
                <div className="absolute inset-y-0 right-1.5 flex items-center">
                  <Tooltip content={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}>
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                      className="ks-btn-ghost p-1.5 text-(--text-muted) hover:text-(--text-primary)"
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </Tooltip>
                </div>
              </div>
              <FieldError message={fieldErrors.password} />
            </div>

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  ยืนยันรหัสผ่าน
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="ks-input pr-10"
                  />
                  <div className="absolute inset-y-0 right-1.5 flex items-center">
                    <Tooltip content={showConfirmPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}>
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                        className="ks-btn-ghost p-1.5 text-(--text-muted) hover:text-(--text-primary)"
                      >
                        {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </Tooltip>
                  </div>
                </div>
                <FieldError message={fieldErrors.confirmPassword} />
              </div>
            )}

            {errorMsg && (
              <div className="rounded-md bg-(--pastel-rose-bg) text-(--pastel-rose-text) px-3 py-2 text-xs">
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

          <div className="pt-3 border-t border-(--border-hairline) space-y-2">
            <button
              type="button"
              onClick={enterLocalGuestMode}
              className="ks-btn-secondary w-full py-2 text-xs inline-flex items-center justify-center gap-1.5"
            >
              เข้าใช้งานโหมด Local Demo ทันที
              <ArrowRight size={13} />
            </button>
            {!isSupabaseConfigured && (
              <p className="text-[11px] text-center text-(--text-muted)">
                ยังไม่ได้ตั้งค่า Supabase ในไฟล์ .env — ระบบพร้อมทำงานในโหมด Local Demo
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
    </TooltipProvider>
  );
};
