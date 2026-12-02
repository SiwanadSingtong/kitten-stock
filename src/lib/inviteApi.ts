import { formatInviteCode, getInviteCodeStatus } from '@/lib/inviteCode';
import { translateInviteError } from '@/lib/inviteErrors';
import { getDefaultPermissionsForRole } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import type {
  InvitableRole,
  InvitableUser,
  InventoryInvitation,
  InventoryInviteCode,
  InviteCodePreview,
  InviteCodeRedemption,
  InviteExpiry,
  PermissionMap,
} from '@/types/inventory';

export interface InviteRpcResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
  errorCode?: string;
  retryAfterSeconds?: number;
  inventoryId?: string;
}

type RpcRecord = Record<string, unknown>;

function mapPermissions(raw: unknown): PermissionMap {
  const base = getDefaultPermissionsForRole('viewer');
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Record<string, unknown>;
  return {
    view_cost_price: Boolean(rec.view_cost_price),
    manage_products: Boolean(rec.manage_products),
    stock_in: Boolean(rec.stock_in),
    stock_out: Boolean(rec.stock_out),
    stock_adjust: Boolean(rec.stock_adjust),
    manage_categories: Boolean(rec.manage_categories),
    manage_suppliers: Boolean(rec.manage_suppliers),
    export_data: Boolean(rec.export_data),
    manage_members: Boolean(rec.manage_members),
    manage_settings: Boolean(rec.manage_settings),
  };
}

export function mapInvitationRow(r: RpcRecord): InventoryInvitation {
  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id ?? r.inventoryId ?? ''),
    inventoryName: r.inventoryName ? String(r.inventoryName) : undefined,
    inventoryCode: r.inventoryCode ? String(r.inventoryCode) : undefined,
    kind: (r.kind === 'code_request' ? 'code_request' : 'direct') as InventoryInvitation['kind'],
    inviteeUserId: String(r.invitee_user_id ?? r.inviteeUserId ?? ''),
    inviteeUsername: String(r.invitee_username ?? r.inviteeUsername ?? ''),
    role: (r.role ? String(r.role) : 'viewer') as InvitableRole,
    permissions: mapPermissions(r.permissions),
    status: (r.status ? String(r.status) : 'pending') as InventoryInvitation['status'],
    inviteCodeId: r.invite_code_id
      ? String(r.invite_code_id)
      : r.inviteCodeId
      ? String(r.inviteCodeId)
      : undefined,
    message: r.message ? String(r.message) : undefined,
    invitedByUsername: String(r.invited_by_username ?? r.invitedByUsername ?? ''),
    expiresAt: r.expires_at
      ? String(r.expires_at)
      : r.expiresAt
      ? String(r.expiresAt)
      : undefined,
    respondedAt: r.responded_at
      ? String(r.responded_at)
      : r.respondedAt
      ? String(r.respondedAt)
      : undefined,
    createdAt: String(r.created_at ?? r.createdAt ?? new Date().toISOString()),
  };
}

export function mapInviteCodeRow(r: RpcRecord): InventoryInviteCode {
  const revokedAt = r.revoked_at
    ? String(r.revoked_at)
    : r.revokedAt
    ? String(r.revokedAt)
    : undefined;
  const expiresAt = r.expires_at
    ? String(r.expires_at)
    : r.expiresAt
    ? String(r.expiresAt)
    : undefined;
  const maxUses =
    r.max_uses !== null && r.max_uses !== undefined
      ? Number(r.max_uses)
      : r.maxUses !== null && r.maxUses !== undefined
      ? Number(r.maxUses)
      : undefined;
  const useCount = Number(r.use_count ?? r.useCount ?? 0);

  return {
    id: String(r.id),
    inventoryId: String(r.inventory_id ?? r.inventoryId ?? ''),
    code: formatInviteCode(String(r.code ?? '')),
    label: r.label ? String(r.label) : undefined,
    role: (r.role ? String(r.role) : 'viewer') as InvitableRole,
    permissions: mapPermissions(r.permissions),
    expiresAt,
    maxUses,
    useCount,
    requireApproval: Boolean(r.require_approval ?? r.requireApproval),
    status: getInviteCodeStatus({ revokedAt, expiresAt, maxUses, useCount }),
    createdByUsername: String(r.created_by_username ?? r.createdByUsername ?? ''),
    createdAt: String(r.created_at ?? r.createdAt ?? new Date().toISOString()),
    revokedAt,
  };
}

export async function searchInvitableUsersRpc(
  inventoryId: string,
  query: string
): Promise<InvitableUser[]> {
  if (!supabase || query.replace(/^@+/, '').trim().length < 2) return [];
  const { data, error } = await supabase.rpc('search_invitable_users', {
    p_inventory_id: inventoryId,
    p_query: query,
  });
  if (error || !data || typeof data !== 'object') return [];
  const payload = data as { ok?: boolean; data?: unknown[] };
  if (!payload.ok || !Array.isArray(payload.data)) return [];
  return payload.data.map((row) => {
    const r = row as RpcRecord;
    return {
      userId: String(r.userId ?? ''),
      username: String(r.username ?? ''),
      displayName: r.displayName ? String(r.displayName) : undefined,
      state: (r.state ? String(r.state) : 'available') as InvitableUser['state'],
    };
  });
}

export async function inviteMemberByUsernameRpc(input: {
  inventoryId: string;
  username: string;
  role: InvitableRole;
  permissions: PermissionMap;
  message?: string;
  expiresInDays?: number;
}): Promise<InviteRpcResult<InventoryInvitation>> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อเชิญสมาชิก' };
  }
  const { data, error } = await supabase.rpc('invite_member_by_username', {
    p_body: input,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as { ok?: boolean; error?: string; data?: RpcRecord };
  if (!payload?.ok) {
    return {
      ok: false,
      errorCode: payload?.error,
      error: translateInviteError(payload?.error, { username: input.username }),
    };
  }
  return {
    ok: true,
    data: payload.data ? mapInvitationRow(payload.data) : undefined,
  };
}

export async function respondInvitationRpc(
  invitationId: string,
  accept: boolean
): Promise<InviteRpcResult<{ inventoryId: string; accepted: boolean }>> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อดำเนินการ' };
  }
  const { data, error } = await supabase.rpc('respond_invitation', {
    p_invitation_id: invitationId,
    p_accept: accept,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as {
    ok?: boolean;
    error?: string;
    inventoryId?: string;
    accepted?: boolean;
  };
  if (!payload?.ok) {
    return {
      ok: false,
      errorCode: payload?.error,
      error: translateInviteError(payload?.error),
    };
  }
  return {
    ok: true,
    data: {
      inventoryId: String(payload.inventoryId ?? ''),
      accepted: Boolean(payload.accepted),
    },
  };
}

export async function createInviteCodeRpc(input: {
  inventoryId: string;
  role: InvitableRole;
  permissions: PermissionMap;
  expiry: InviteExpiry | null;
  maxUses: number | null;
  requireApproval: boolean;
  label?: string;
}): Promise<InviteRpcResult<InventoryInviteCode>> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อสร้างโค้ดเชิญ' };
  }
  const { data, error } = await supabase.rpc('create_invite_code', {
    p_body: input,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as { ok?: boolean; error?: string; data?: RpcRecord };
  if (!payload?.ok || !payload.data) {
    return {
      ok: false,
      errorCode: payload?.error,
      error: translateInviteError(payload?.error),
    };
  }
  return { ok: true, data: mapInviteCodeRow(payload.data) };
}

export async function updateInviteCodeRpc(input: {
  codeId: string;
  label?: string;
  expiry?: InviteExpiry | null;
  maxUses?: number | null;
  requireApproval?: boolean;
}): Promise<InviteRpcResult<InventoryInviteCode>> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อแก้ไขโค้ดเชิญ' };
  }
  const { data, error } = await supabase.rpc('update_invite_code', {
    p_body: input,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as { ok?: boolean; error?: string; data?: RpcRecord };
  if (!payload?.ok || !payload.data) {
    return {
      ok: false,
      errorCode: payload?.error,
      error: translateInviteError(payload?.error),
    };
  }
  return { ok: true, data: mapInviteCodeRow(payload.data) };
}

export async function revokeInviteCodeRpc(codeId: string): Promise<InviteRpcResult> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อยกเลิกโค้ดเชิญ' };
  }
  const { data, error } = await supabase.rpc('revoke_invite_code', {
    p_code_id: codeId,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as { ok?: boolean; error?: string };
  if (!payload?.ok) {
    return {
      ok: false,
      errorCode: payload?.error,
      error: translateInviteError(payload?.error),
    };
  }
  return { ok: true };
}

export async function previewInviteCodeRpc(
  code: string
): Promise<InviteRpcResult<InviteCodePreview>> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อตรวจสอบโค้ดเชิญ' };
  }
  const { data, error } = await supabase.rpc('preview_invite_code', {
    p_code: code,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as {
    ok?: boolean;
    error?: string;
    retryAfterSeconds?: number;
    data?: RpcRecord;
  };
  if (!payload?.ok || !payload.data) {
    return {
      ok: false,
      errorCode: payload?.error,
      retryAfterSeconds: payload?.retryAfterSeconds,
      error: translateInviteError(payload?.error, {
        retryAfterSeconds: payload?.retryAfterSeconds,
        self: true,
      }),
    };
  }
  const r = payload.data;
  return {
    ok: true,
    data: {
      inventoryId: String(r.inventoryId ?? ''),
      inventoryName: String(r.inventoryName ?? ''),
      inventoryCode: String(r.inventoryCode ?? ''),
      ownerUsername: String(r.ownerUsername ?? ''),
      memberCount: Number(r.memberCount ?? 1),
      role: (r.role ? String(r.role) : 'viewer') as InvitableRole,
      permissions: mapPermissions(r.permissions),
      requireApproval: Boolean(r.requireApproval),
      expiresAt: r.expiresAt ? String(r.expiresAt) : undefined,
      alreadyMember: Boolean(r.alreadyMember),
    },
  };
}

export async function redeemInviteCodeRpc(code: string): Promise<
  InviteRpcResult<{
    result: 'joined' | 'pending_approval';
    inventoryId: string;
    inventoryName?: string;
  }>
> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อเข้าร่วมคลังด้วยโค้ดเชิญ' };
  }
  const { data, error } = await supabase.rpc('redeem_invite_code', {
    p_code: code,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as {
    ok?: boolean;
    error?: string;
    retryAfterSeconds?: number;
    result?: 'joined' | 'pending_approval';
    inventoryId?: string;
    inventoryName?: string;
  };
  if (!payload?.ok) {
    return {
      ok: false,
      errorCode: payload?.error,
      retryAfterSeconds: payload?.retryAfterSeconds,
      inventoryId: payload?.inventoryId ? String(payload.inventoryId) : undefined,
      error: translateInviteError(payload?.error, {
        retryAfterSeconds: payload?.retryAfterSeconds,
        self: true,
      }),
    };
  }
  return {
    ok: true,
    inventoryId: payload.inventoryId ? String(payload.inventoryId) : undefined,
    data: {
      result: payload.result === 'pending_approval' ? 'pending_approval' : 'joined',
      inventoryId: String(payload.inventoryId ?? ''),
      inventoryName: payload.inventoryName ? String(payload.inventoryName) : undefined,
    },
  };
}

export async function reviewJoinRequestRpc(
  invitationId: string,
  approve: boolean
): Promise<InviteRpcResult> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อดำเนินการ' };
  }
  const { data, error } = await supabase.rpc('review_join_request', {
    p_invitation_id: invitationId,
    p_approve: approve,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as { ok?: boolean; error?: string };
  if (!payload?.ok) {
    return {
      ok: false,
      errorCode: payload?.error,
      error: translateInviteError(payload?.error),
    };
  }
  return { ok: true };
}

export async function revokeInvitationRpc(invitationId: string): Promise<InviteRpcResult> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อดำเนินการ' };
  }
  const { data, error } = await supabase.rpc('revoke_invitation', {
    p_invitation_id: invitationId,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as { ok?: boolean; error?: string };
  if (!payload?.ok) {
    return {
      ok: false,
      errorCode: payload?.error,
      error: translateInviteError(payload?.error),
    };
  }
  return { ok: true };
}

export async function listMyPendingInvitationsRpc(): Promise<
  InviteRpcResult<InventoryInvitation[]>
> {
  if (!supabase) return { ok: true, data: [] };
  const { data, error } = await supabase.rpc('list_my_pending_invitations');
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as { ok?: boolean; error?: string; data?: unknown[] };
  if (!payload?.ok) {
    return {
      ok: false,
      errorCode: payload?.error,
      error: translateInviteError(payload?.error),
    };
  }
  const rows = Array.isArray(payload.data)
    ? payload.data.map((r) => mapInvitationRow(r as RpcRecord))
    : [];
  return { ok: true, data: rows };
}

export async function updateMemberPermissionsRpc(
  memberId: string,
  role: InvitableRole,
  permissions: PermissionMap
): Promise<InviteRpcResult> {
  if (!supabase) {
    return { ok: false, error: 'ต้องเข้าสู่ระบบเพื่อแก้ไขสิทธิ์สมาชิก' };
  }
  const { data, error } = await supabase.rpc('update_member_permissions', {
    p_member_id: memberId,
    p_role: role,
    p_permissions: permissions,
  });
  if (error) {
    return { ok: false, error: translateInviteError(error.message) };
  }
  const payload = data as { ok?: boolean; error?: string };
  if (!payload?.ok) {
    return {
      ok: false,
      errorCode: payload?.error,
      error: translateInviteError(payload?.error),
    };
  }
  return { ok: true };
}

export async function fetchInviteCodeRedemptions(
  inviteCodeId: string
): Promise<InviteRpcResult<InviteCodeRedemption[]>> {
  if (!supabase) return { ok: true, data: [] };
  const { data, error } = await supabase
    .from('inventory_invite_redemptions')
    .select('*')
    .eq('invite_code_id', inviteCodeId)
    .order('created_at', { ascending: false });

  if (error) {
    return { ok: false, error: error.message };
  }
  const rows: InviteCodeRedemption[] = (data || []).map((r) => {
    const rec = r as RpcRecord;
    return {
      id: String(rec.id),
      inviteCodeId: String(rec.invite_code_id),
      inventoryId: String(rec.inventory_id),
      userId: String(rec.user_id),
      username: String(rec.username),
      result: rec.result === 'pending_approval' ? 'pending_approval' : 'joined',
      createdAt: String(rec.created_at),
    };
  });
  return { ok: true, data: rows };
}
