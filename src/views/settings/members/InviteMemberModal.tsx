'use client';

import {
  AlertTriangle,
  AtSign,
  Check,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { FieldError } from '@/components/ui/FieldError';
import { FormLabel } from '@/components/ui/FormLabel';
import { Modal } from '@/components/ui/Modal';
import { useInventory } from '@/context/InventoryContext';
import { formatThaiDate } from '@/lib/format';
import { buildInviteLink, expiryToLabel } from '@/lib/inviteCode';
import {
  clampPermissionsToMember,
  getDefaultPermissionsForRole,
  ROLE_META,
} from '@/lib/permissions';
import { useActionLoading } from '@/lib/useActionLoading';
import { useDebounce } from '@/lib/useDebounce';
import {
  createInviteCodeSchema,
  type FieldErrors,
  usernameInviteSchema,
  validateWithSchema,
} from '@/schemas';
import type {
  InvitableRole,
  InvitableUser,
  InventoryInviteCode,
  InviteExpiry,
  InviteExpiryUnit,
  PermissionMap,
} from '@/types/inventory';
import { RolePermissionsPicker } from './RolePermissionsPicker';

type InviteTab = 'username' | 'code';
type ExpiryPresetId = '30m' | '1h' | '24h' | '7d' | '30d' | 'custom' | 'never';
type MaxUsesPresetId = '1' | '5' | '10' | '25' | 'custom' | 'unlimited';

const EXPIRY_PRESETS: Array<{ id: ExpiryPresetId; label: string }> = [
  { id: '30m', label: '30 นาที' },
  { id: '1h', label: '1 ชม.' },
  { id: '24h', label: '24 ชม.' },
  { id: '7d', label: '7 วัน' },
  { id: '30d', label: '30 วัน' },
  { id: 'custom', label: 'กำหนดเอง' },
  { id: 'never', label: 'ไม่หมดอายุ' },
];

const MAX_USES_PRESETS: Array<{ id: MaxUsesPresetId; label: string }> = [
  { id: '1', label: 'ครั้งเดียว' },
  { id: '5', label: '5 คน' },
  { id: '10', label: '10 คน' },
  { id: '25', label: '25 คน' },
  { id: 'custom', label: 'กำหนดเอง' },
  { id: 'unlimited', label: 'ไม่จำกัด' },
];

interface InviteMemberModalProps {
  open: boolean;
  onClose: () => void;
  defaultTab?: InviteTab;
}

export const InviteMemberModal: React.FC<InviteMemberModalProps> = ({
  open,
  onClose,
  defaultTab = 'username',
}) => {
  const {
    activeInventory,
    currentMembership,
    searchInvitableUsers,
    inviteMemberByUsername,
    createInviteCode,
    showToast,
  } = useInventory();

  const [tab, setTab] = useState<InviteTab>(defaultTab);
  const [role, setRole] = useState<InvitableRole>('staff');
  const [permissions, setPermissions] = useState<PermissionMap>(() =>
    clampPermissionsToMember(getDefaultPermissionsForRole('staff'), currentMembership)
  );

  // Tab 1: @username
  const [usernameInput, setUsernameInput] = useState('');
  const [message, setMessage] = useState('');
  const [suggestions, setSuggestions] = useState<InvitableUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const { debouncedValue: debouncedQuery } = useDebounce(usernameInput, 300);
  const searchSeqRef = useRef(0);

  // Tab 2: Invite code
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPresetId>('7d');
  const [customExpValue, setCustomExpValue] = useState('3');
  const [customExpUnit, setCustomExpUnit] = useState<InviteExpiryUnit>('days');
  const [maxUsesPreset, setMaxUsesPreset] = useState<MaxUsesPresetId>('1');
  const [customMaxUses, setCustomMaxUses] = useState('15');
  const [requireApproval, setRequireApproval] = useState(false);
  const [label, setLabel] = useState('');
  const [createdCode, setCreatedCode] = useState<InventoryInviteCode | null>(null);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  const [errors, setErrors] = useState<FieldErrors>({});
  const submitAction = useActionLoading();

  const handleOpenChangeReset = () => {
    setTab(defaultTab);
    setRole('staff');
    setPermissions(
      clampPermissionsToMember(getDefaultPermissionsForRole('staff'), currentMembership)
    );
    setUsernameInput('');
    setMessage('');
    setSuggestions([]);
    setDropdownOpen(false);
    setExpiryPreset('7d');
    setCustomExpValue('3');
    setCustomExpUnit('days');
    setMaxUsesPreset('1');
    setCustomMaxUses('15');
    setRequireApproval(false);
    setLabel('');
    setCreatedCode(null);
    setCopiedType(null);
    setErrors({});
  };

  const handleClose = () => {
    handleOpenChangeReset();
    onClose();
  };

  // Debounced autocomplete search (external Supabase RPC)
  useEffect(() => {
    if (!open || tab !== 'username') return;
    const clean = debouncedQuery.replace(/^@+/, '').trim();
    if (clean.length < 2) {
      return;
    }
    const seq = ++searchSeqRef.current;
    let cancelled = false;
    void Promise.resolve()
      .then(() => {
        if (!cancelled) setSearching(true);
        return searchInvitableUsers(clean);
      })
      .then((rows) => {
        if (cancelled || seq !== searchSeqRef.current) return;
        setSuggestions(rows);
        setSearching(false);
      })
      .catch(() => {
        if (!cancelled && seq === searchSeqRef.current) {
          setSearching(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, open, searchInvitableUsers, tab]);

  const cleanDebounced = debouncedQuery.replace(/^@+/, '').trim();
  const showSuggestionsBox =
    dropdownOpen && tab === 'username' && cleanDebounced.length >= 2;

  const resolveExpiry = (): InviteExpiry | null => {
    switch (expiryPreset) {
      case '30m':
        return { value: 30, unit: 'minutes' };
      case '1h':
        return { value: 1, unit: 'hours' };
      case '24h':
        return { value: 24, unit: 'hours' };
      case '7d':
        return { value: 7, unit: 'days' };
      case '30d':
        return { value: 30, unit: 'days' };
      case 'never':
        return null;
      case 'custom':
        return {
          value: customExpValue.trim() === '' ? 0 : Number(customExpValue),
          unit: customExpUnit,
        };
    }
  };

  const resolveMaxUses = (): number | null => {
    if (maxUsesPreset === 'unlimited') return null;
    if (maxUsesPreset === 'custom') {
      return customMaxUses.trim() === '' ? 0 : Number(customMaxUses);
    }
    return Number(maxUsesPreset);
  };

  const handleSubmitUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = validateWithSchema(usernameInviteSchema, {
      username: usernameInput,
      role,
      permissions: clampPermissionsToMember(permissions, currentMembership),
      message: message || undefined,
    });
    if (!parsed.ok) {
      setErrors(parsed.fieldErrors);
      return;
    }
    setErrors({});
    await submitAction.run(async () => {
      const res = await inviteMemberByUsername(parsed.data);
      if (!res.ok) {
        setErrors({ username: res.error || 'ส่งคำเชิญไม่สำเร็จ' });
        showToast(res.error || 'ส่งคำเชิญไม่สำเร็จ', 'error');
        return;
      }
      handleClose();
    });
  };

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const expiry = resolveExpiry();
    const maxUses = resolveMaxUses();
    const parsed = validateWithSchema(createInviteCodeSchema, {
      role,
      permissions: clampPermissionsToMember(permissions, currentMembership),
      expiry,
      maxUses,
      requireApproval,
      label: label || undefined,
    });
    if (!parsed.ok) {
      setErrors(parsed.fieldErrors);
      return;
    }
    setErrors({});
    await submitAction.run(async () => {
      const res = await createInviteCode(parsed.data);
      if (!res.ok || !res.code) {
        setErrors({ _form: res.error || 'สร้างโค้ดเชิญไม่สำเร็จ' });
        showToast(res.error || 'สร้างโค้ดเชิญไม่สำเร็จ', 'error');
        return;
      }
      setCreatedCode(res.code);
    });
  };

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      showToast(type === 'code' ? 'คัดลอกโค้ดเชิญแล้ว' : 'คัดลอกลิงก์เชิญแล้ว');
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      showToast('ไม่สามารถคัดลอกไปยังคลิปบอร์ดได้', 'error');
    }
  };

  const stateBadge = (state: InvitableUser['state']) => {
    if (state === 'already_member') {
      return <span className="ks-badge ks-badge-neutral">เป็นสมาชิกแล้ว</span>;
    }
    if (state === 'pending_invite') {
      return <span className="ks-badge ks-badge-warning">รอตอบรับ</span>;
    }
    if (state === 'self') {
      return <span className="ks-badge ks-badge-neutral">บัญชีของคุณ</span>;
    }
    return <span className="ks-badge ks-badge-positive">เชิญได้</span>;
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={createdCode ? 'สร้างโค้ดเชิญสำเร็จ' : 'เชิญสมาชิกเข้าร่วมคลังสินค้า'}
      subtitle={`คลัง: ${activeInventory?.name || '-'}`}
      maxWidthClass="sm:max-w-2xl"
      autoFocus={false}
    >
      {createdCode ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-(--border-strong) bg-(--bg-subtle) p-5 text-center space-y-3">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-(--pastel-sage-text)">
              <ShieldCheck size={15} />
              พร้อมแชร์ให้ผู้ร่วมงานเข้าร่วมคลัง
            </div>
            <div className="font-mono-num text-2xl sm:text-3xl font-bold tracking-[0.14em] text-(--text-primary) select-all">
              {createdCode.code}
            </div>
            {createdCode.label && (
              <div className="text-xs font-medium text-(--text-secondary)">
                {createdCode.label}
              </div>
            )}
            <div className="text-xs text-(--text-muted) flex items-center justify-center gap-2 flex-wrap">
              <span>
                {createdCode.expiresAt
                  ? `หมดอายุ ${formatThaiDate(createdCode.expiresAt.slice(0, 10))}`
                  : 'ไม่หมดอายุ'}
              </span>
              <span>·</span>
              <span>
                {createdCode.maxUses ? `ใช้ได้ ${createdCode.maxUses} ครั้ง` : 'ไม่จำกัดจำนวนครั้ง'}
              </span>
              <span>·</span>
              <span>สิทธิ์ {ROLE_META[createdCode.role].label}</span>
              {createdCode.requireApproval && (
                <>
                  <span>·</span>
                  <span className="text-(--pastel-ochre-text)">ต้องอนุมัติก่อนเข้าร่วม</span>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopy(createdCode.code, 'code')}
              className="ks-btn-primary py-2.5 px-4 text-xs inline-flex items-center justify-center gap-1.5"
            >
              {copiedType === 'code' ? <Check size={14} /> : <Copy size={14} />}
              {copiedType === 'code' ? 'คัดลอกโค้ดแล้ว' : 'คัดลอกโค้ดเชิญ'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy(buildInviteLink(createdCode.code), 'link')}
              className="ks-btn-secondary py-2.5 px-4 text-xs inline-flex items-center justify-center gap-1.5"
            >
              {copiedType === 'link' ? <Check size={14} /> : <Link2 size={14} />}
              {copiedType === 'link' ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์เชิญ (/join)'}
            </button>
          </div>

          <div className="flex justify-end pt-2 border-t border-(--border-hairline)">
            <button type="button" onClick={handleClose} className="ks-btn-ghost px-4 py-2 text-xs">
              เสร็จสิ้น
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-(--bg-subtle) border border-(--border-hairline)">
            <button
              type="button"
              onClick={() => {
                setTab('username');
                setErrors({});
              }}
              className={`py-2 px-3 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'username'
                  ? 'bg-(--bg-surface) text-(--text-primary) shadow-xs border border-(--border-hairline)'
                  : 'text-(--text-secondary) hover:text-(--text-primary)'
              }`}
            >
              <AtSign size={14} />
              เชิญด้วย @username
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('code');
                setErrors({});
              }}
              className={`py-2 px-3 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                tab === 'code'
                  ? 'bg-(--bg-surface) text-(--text-primary) shadow-xs border border-(--border-hairline)'
                  : 'text-(--text-secondary) hover:text-(--text-primary)'
              }`}
            >
              <KeyRound size={14} />
              สร้างโค้ดเชิญ
            </button>
          </div>

          {tab === 'username' ? (
            <form onSubmit={handleSubmitUsername} className="space-y-4">
              <div className="relative">
                <FormLabel required>ชื่อผู้ใช้ (Username)</FormLabel>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-xs font-mono-num font-semibold text-(--text-muted) pointer-events-none">
                    @
                  </span>
                  <input
                    type="text"
                    value={usernameInput}
                    onFocus={() => setDropdownOpen(true)}
                    onChange={(e) => {
                      setUsernameInput(e.target.value.replace(/^@+/, ''));
                      setDropdownOpen(true);
                      if (errors.username) setErrors((prev) => ({ ...prev, username: '' }));
                    }}
                    placeholder="somchai_wh"
                    className="ks-input pl-7 pr-9 font-mono-num"
                    autoComplete="off"
                  />
                  {searching && (
                    <Loader2
                      size={14}
                      className="animate-spin absolute right-3 text-(--text-muted)"
                    />
                  )}
                </div>
                <FieldError message={errors.username} />

                {showSuggestionsBox && (
                  <div className="mt-1.5 rounded-lg border border-(--border-strong) bg-(--bg-surface) shadow-lg overflow-hidden divide-y divide-(--border-hairline)">
                    {searching && suggestions.length === 0 ? (
                      <div className="p-3 text-xs text-(--text-muted) flex items-center gap-2">
                        <Loader2 size={13} className="animate-spin" />
                        กำลังค้นหาผู้ใช้...
                      </div>
                    ) : suggestions.length === 0 ? (
                      <div className="p-2">
                        <EmptyState
                          variant="no-results"
                          compact
                          bordered={false}
                          title={`ไม่พบผู้ใช้ @${cleanDebounced}`}
                          description="ตรวจสอบชื่อผู้ใช้ให้ถูกต้อง ผู้รับเชิญต้องสมัครสมาชิกแล้ว"
                        />
                      </div>
                    ) : (
                      suggestions.map((u) => {
                        const disabled = u.state !== 'available';
                        return (
                          <button
                            key={u.userId}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setUsernameInput(u.username);
                              setDropdownOpen(false);
                              setErrors((prev) => ({ ...prev, username: '' }));
                            }}
                            className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                              disabled
                                ? 'opacity-60 cursor-not-allowed bg-(--bg-subtle)'
                                : 'hover:bg-(--bg-hover)'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-mono-num font-semibold text-(--text-primary) truncate">
                                @{u.username}
                              </div>
                              {u.displayName && u.displayName !== u.username && (
                                <div className="text-[11px] text-(--text-muted) truncate">
                                  {u.displayName}
                                </div>
                              )}
                            </div>
                            {stateBadge(u.state)}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              <RolePermissionsPicker
                currentMembership={currentMembership}
                role={role}
                permissions={permissions}
                onChangeRole={(nextRole, clamped) => {
                  setRole(nextRole);
                  setPermissions(clamped);
                }}
                onChangePermissions={setPermissions}
              />

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-(--text-secondary)">
                    ข้อความแนบคำเชิญ (ไม่บังคับ)
                  </label>
                  <span className="text-[10.5px] font-mono-num text-(--text-muted)">
                    {message.length}/200
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={200}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="เช่น เชิญเข้าคลังหลักเพื่อช่วยเช็กสต็อกประจำวัน (คำเชิญมีอายุ 7 วัน)"
                  className="ks-input resize-none"
                />
                <FieldError message={errors.message} />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-(--border-hairline)">
                <button
                  type="button"
                  disabled={submitAction.loading}
                  onClick={handleClose}
                  className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitAction.loading}
                  className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {submitAction.loading ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <UserPlus size={13} />
                  )}
                  {submitAction.loading ? 'กำลังส่งคำเชิญ...' : 'ส่งคำเชิญ'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmitCode} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-(--text-secondary) mb-1">
                  ชื่อเรียกโค้ด (เพื่อจำว่าแจกให้ใคร — ไม่บังคับ)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="เช่น พนักงานพาร์ทไทม์ ธ.ค. / กลุ่ม LINE หน้าร้าน"
                  className="ks-input"
                />
                <FieldError message={errors.label} />
              </div>

              {/* Expiry Presets */}
              <div className="space-y-2">
                <FormLabel required>อายุของโค้ด</FormLabel>
                <div className="flex flex-wrap gap-1.5">
                  {EXPIRY_PRESETS.map((p) => {
                    const active = expiryPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setExpiryPreset(p.id)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                          active
                            ? 'border-(--text-primary) bg-(--text-primary) text-(--text-inverse)'
                            : 'border-(--border-hairline) bg-(--bg-subtle) text-(--text-secondary) hover:border-(--border-strong)'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                {expiryPreset === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <input
                      type="number"
                      min={1}
                      value={customExpValue}
                      onChange={(e) => setCustomExpValue(e.target.value)}
                      className="ks-input font-mono-num"
                      placeholder="ตัวเลข"
                    />
                    <select
                      value={customExpUnit}
                      onChange={(e) => setCustomExpUnit(e.target.value as InviteExpiryUnit)}
                      className="ks-input"
                    >
                      <option value="minutes">นาที (ขั้นต่ำ 5 นาที)</option>
                      <option value="hours">ชั่วโมง</option>
                      <option value="days">วัน (สูงสุด 90 วัน)</option>
                    </select>
                  </div>
                )}

                {expiryPreset === 'never' && (
                  <div className="rounded-lg border border-(--pastel-ochre-bg) bg-(--pastel-ochre-bg)/35 px-3 py-2 text-[11px] text-(--pastel-ochre-text) flex items-start gap-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <span>
                      โค้ดที่ไม่หมดอายุควรเปิดใช้ &quot;ต้องอนุมัติก่อนเข้าร่วม&quot; หรือจำกัดจำนวนครั้งเพื่อความปลอดภัย
                    </span>
                  </div>
                )}
                <FieldError message={errors.expiry} />
              </div>

              {/* Max Uses Presets */}
              <div className="space-y-2">
                <FormLabel required>จำนวนครั้งที่ใช้ได้</FormLabel>
                <div className="flex flex-wrap gap-1.5">
                  {MAX_USES_PRESETS.map((p) => {
                    const active = maxUsesPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setMaxUsesPreset(p.id)}
                        className={`px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors ${
                          active
                            ? 'border-(--text-primary) bg-(--text-primary) text-(--text-inverse)'
                            : 'border-(--border-hairline) bg-(--bg-subtle) text-(--text-secondary) hover:border-(--border-strong)'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                {maxUsesPreset === 'custom' && (
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={customMaxUses}
                    onChange={(e) => setCustomMaxUses(e.target.value)}
                    placeholder="ระบุจำนวนครั้ง (1–500)"
                    className="ks-input font-mono-num"
                  />
                )}
                <FieldError message={errors.maxUses} />
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-(--border-hairline) bg-(--bg-subtle) p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireApproval}
                  onChange={(e) => setRequireApproval(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-(--text-primary)"
                />
                <span className="text-xs">
                  <span className="font-medium text-(--text-primary) block">
                    ต้องอนุมัติก่อนเข้าร่วมคลัง
                  </span>
                  <span className="text-[11px] text-(--text-muted)">
                    เหมาะสำหรับโค้ดที่ส่งในกลุ่มแชต ผู้ใช้ที่กรอกโค้ดจะเข้าสู่คิวรออนุมัติจากผู้จัดการก่อน
                  </span>
                </span>
              </label>

              <RolePermissionsPicker
                currentMembership={currentMembership}
                role={role}
                permissions={permissions}
                onChangeRole={(nextRole, clamped) => {
                  setRole(nextRole);
                  setPermissions(clamped);
                }}
                onChangePermissions={setPermissions}
              />

              <FieldError message={errors._form} />

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-(--border-hairline) flex-wrap">
                <span className="text-[11px] text-(--text-muted)">
                  อายุ {expiryToLabel(resolveExpiry())} ·{' '}
                  {resolveMaxUses() ? `${resolveMaxUses()} ครั้ง` : 'ไม่จำกัดครั้ง'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={submitAction.loading}
                    onClick={handleClose}
                    className="ks-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={submitAction.loading}
                    className="ks-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {submitAction.loading ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <KeyRound size={13} />
                    )}
                    {submitAction.loading ? 'กำลังสร้างโค้ด...' : 'สร้างโค้ดเชิญ'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
};
