-- ============================================================================
-- Kitten Stock — Multi-Inventory, Granular Member Permissions & Stock Schema
-- วิธีรัน: ตั้งค่า DATABASE_URL ในไฟล์ .env แล้วรันคำสั่ง `npm run db:push`
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. ตารางโปรไฟล์ผู้ใช้ (เชื่อมกับ auth.users เพื่อค้นหาตอนเชิญเข้าคลังด้วย username)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Authenticated users can view profiles" on public.profiles;
create policy "Authenticated users can view profiles"
  on public.profiles for select to authenticated
  using (true);

drop policy if exists "Users can upsert own profile" on public.profiles;
create policy "Users can upsert own profile"
  on public.profiles for all to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. ตารางคลังสินค้า (Inventories — รองรับหลายคลังแยกอิสระต่อผู้ใช้)
create table if not exists public.inventories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_username text not null,
  name text not null,
  code text not null,
  description text,
  currency text not null default 'THB',
  allow_negative_stock boolean not null default false,
  default_min_stock int not null default 5,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. ตารางสมาชิกคลังและสิทธิ์รายข้อ (Inventory Members + Granular JSONB Permissions)
create table if not exists public.inventory_members (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  username text not null,
  display_name text,
  role text not null check (role in ('owner', 'manager', 'staff', 'viewer')),
  permissions jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active', 'invited')),
  invited_by text not null,
  joined_at timestamptz not null default now(),
  unique (inventory_id, username)
);

-- Helper Function ตรวจสอบว่าผู้ใช้เป็นสมาชิกคลังนั้น (หรือเป็นเจ้าของคลัง) หรือไม่
create or replace function public.is_inventory_member(p_inventory_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.inventories
    where id = p_inventory_id
      and owner_id = auth.uid()
  )
  or exists (
    select 1 from public.inventory_members
    where inventory_id = p_inventory_id
      and user_id = auth.uid()
  );
$$;

-- Helper Function ตรวจสอบสิทธิ์รายข้อในคลังนั้น (เจ้าของคลังมีสิทธิ์ทุกข้อเสมอ)
create or replace function public.has_inventory_permission(p_inventory_id uuid, p_perm text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.inventories
    where id = p_inventory_id
      and owner_id = auth.uid()
  )
  or exists (
    select 1 from public.inventory_members
    where inventory_id = p_inventory_id
      and user_id = auth.uid()
      and (
        role = 'owner'
        or coalesce((permissions->>p_perm)::boolean, false) = true
      )
  );
$$;

alter table public.inventories enable row level security;
alter table public.inventory_members enable row level security;

drop policy if exists "Members can read their inventories" on public.inventories;
create policy "Members can read their inventories"
  on public.inventories for select to authenticated
  using (owner_id = auth.uid() or public.is_inventory_member(id));

drop policy if exists "Users can create inventories" on public.inventories;
create policy "Users can create inventories"
  on public.inventories for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Authorized users can update inventory" on public.inventories;
create policy "Authorized users can update inventory"
  on public.inventories for update to authenticated
  using (owner_id = auth.uid() or public.has_inventory_permission(id, 'manage_settings'));

drop policy if exists "Owner can delete inventory" on public.inventories;
create policy "Owner can delete inventory"
  on public.inventories for delete to authenticated
  using (owner_id = auth.uid());

drop policy if exists "Members can view inventory members" on public.inventory_members;
create policy "Members can view inventory members"
  on public.inventory_members for select to authenticated
  using (public.is_inventory_member(inventory_id));

drop policy if exists "Managers can manage inventory members" on public.inventory_members;
drop policy if exists "Owner can insert self membership" on public.inventory_members;
create policy "Owner can insert self membership"
  on public.inventory_members for insert to authenticated
  with check (
    user_id = auth.uid()
    and role = 'owner'
    and status = 'active'
    and exists (
      select 1 from public.inventories
      where id = inventory_id
        and owner_id = auth.uid()
    )
  );

drop policy if exists "Authorized users can delete non-owner members" on public.inventory_members;
create policy "Authorized users can delete non-owner members"
  on public.inventory_members for delete to authenticated
  using (
    role <> 'owner'
    and (
      exists (
        select 1 from public.inventories
        where id = inventory_id
          and owner_id = auth.uid()
      )
      or (
        public.has_inventory_permission(inventory_id, 'manage_members')
        and role in ('staff', 'viewer')
      )
    )
  );

-- 4. หมวดหมู่สินค้า, จุดจัดเก็บ, ซัพพลายเออร์, สินค้า และความเคลื่อนไหวสต็อก
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  name text not null,
  code text not null,
  color text not null default 'neutral',
  description text,
  updated_at timestamptz not null default now()
);

create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  name text not null,
  code text not null,
  address text,
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  name text not null,
  contact_name text,
  phone text,
  line_id text,
  email text,
  lead_time_days int,
  notes text,
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  sku text not null,
  barcode text,
  name text not null,
  category_id uuid references public.categories(id) on delete set null,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  supplier_id uuid references public.suppliers(id) on delete set null,
  unit text not null default 'ชิ้น',
  cost_price numeric(12,2) not null default 0,
  selling_price numeric(12,2) not null default 0,
  stock_qty int not null default 0,
  previous_stock_qty int,
  stock_updated_at timestamptz,
  min_stock int not null default 5,
  bin_location text,
  image_url text,
  status text not null default 'active' check (status in ('active', 'archived')),
  notes text,
  updated_at timestamptz not null default now(),
  unique (inventory_id, sku)
);

alter table public.products add column if not exists previous_stock_qty int;
alter table public.products add column if not exists stock_updated_at timestamptz;

-- สต็อกแยกตามจุดจัดเก็บจริง (Multi-Warehouse Stock Ledger)
create table if not exists public.product_warehouse_stocks (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  stock_qty int not null default 0,
  previous_stock_qty int,
  stock_updated_at timestamptz,
  bin_location text,
  updated_at timestamptz not null default now(),
  unique (product_id, warehouse_id)
);

alter table public.product_warehouse_stocks add column if not exists previous_stock_qty int;
alter table public.product_warehouse_stocks add column if not exists stock_updated_at timestamptz;

create index if not exists idx_pws_inventory on public.product_warehouse_stocks(inventory_id);
create index if not exists idx_pws_product on public.product_warehouse_stocks(product_id);
create index if not exists idx_pws_warehouse on public.product_warehouse_stocks(warehouse_id);

-- Backfill ยอดสต็อกเดิมลงตารางแยกจุดจัดเก็บ (Idempotent)
insert into public.product_warehouse_stocks (inventory_id, product_id, warehouse_id, stock_qty, bin_location)
select p.inventory_id, p.id, p.warehouse_id, p.stock_qty, p.bin_location
from public.products p
where p.warehouse_id is not null
on conflict (product_id, warehouse_id) do nothing;

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  to_warehouse_id uuid references public.warehouses(id) on delete set null,
  movement_type text not null check (movement_type in ('IN', 'OUT', 'ADJUST', 'TRANSFER')),
  quantity_change int not null,
  before_qty int not null,
  after_qty int not null,
  unit_cost numeric(12,2),
  reference_no text,
  note text,
  movement_date date not null default current_date,
  created_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  count_date date not null default current_date,
  note text,
  items jsonb not null default '[]'::jsonb,
  total_variance_units int not null default 0,
  created_by text not null,
  created_at timestamptz not null default now()
);

-- เปิด RLS บนทุกตารางย่อย
alter table public.categories enable row level security;
alter table public.warehouses enable row level security;
alter table public.suppliers enable row level security;
alter table public.products enable row level security;
alter table public.product_warehouse_stocks enable row level security;
alter table public.stock_movements enable row level security;
alter table public.stock_counts enable row level security;

-- Read Policies (สมาชิกทุกคนในคลังอ่านข้อมูลคลังนั้นได้)
drop policy if exists "Members read categories" on public.categories;
create policy "Members read categories" on public.categories for select to authenticated using (public.is_inventory_member(inventory_id));
drop policy if exists "Manage categories" on public.categories;
create policy "Manage categories" on public.categories for all to authenticated
  using (public.has_inventory_permission(inventory_id, 'manage_categories'))
  with check (public.has_inventory_permission(inventory_id, 'manage_categories'));

drop policy if exists "Members read warehouses" on public.warehouses;
create policy "Members read warehouses" on public.warehouses for select to authenticated using (public.is_inventory_member(inventory_id));
drop policy if exists "Manage warehouses" on public.warehouses;
create policy "Manage warehouses" on public.warehouses for all to authenticated
  using (public.has_inventory_permission(inventory_id, 'manage_categories'))
  with check (public.has_inventory_permission(inventory_id, 'manage_categories'));

drop policy if exists "Members read suppliers" on public.suppliers;
create policy "Members read suppliers" on public.suppliers for select to authenticated using (public.is_inventory_member(inventory_id));
drop policy if exists "Manage suppliers" on public.suppliers;
create policy "Manage suppliers" on public.suppliers for all to authenticated
  using (public.has_inventory_permission(inventory_id, 'manage_suppliers'))
  with check (public.has_inventory_permission(inventory_id, 'manage_suppliers'));

drop policy if exists "Members read products" on public.products;
create policy "Members read products" on public.products for select to authenticated using (public.is_inventory_member(inventory_id));
drop policy if exists "Manage products" on public.products;
create policy "Manage products" on public.products for all to authenticated
  using (public.has_inventory_permission(inventory_id, 'manage_products'))
  with check (public.has_inventory_permission(inventory_id, 'manage_products'));

drop policy if exists "Members read product warehouse stocks" on public.product_warehouse_stocks;
create policy "Members read product warehouse stocks" on public.product_warehouse_stocks
  for select to authenticated using (public.is_inventory_member(inventory_id));
drop policy if exists "Manage product warehouse stocks" on public.product_warehouse_stocks;
create policy "Manage product warehouse stocks" on public.product_warehouse_stocks
  for all to authenticated
  using (
    public.has_inventory_permission(inventory_id, 'manage_products')
    or public.has_inventory_permission(inventory_id, 'stock_in')
    or public.has_inventory_permission(inventory_id, 'stock_out')
    or public.has_inventory_permission(inventory_id, 'stock_adjust')
  )
  with check (
    public.has_inventory_permission(inventory_id, 'manage_products')
    or public.has_inventory_permission(inventory_id, 'stock_in')
    or public.has_inventory_permission(inventory_id, 'stock_out')
    or public.has_inventory_permission(inventory_id, 'stock_adjust')
  );

drop policy if exists "Members read movements" on public.stock_movements;
create policy "Members read movements" on public.stock_movements for select to authenticated using (public.is_inventory_member(inventory_id));
drop policy if exists "Insert movements" on public.stock_movements;
create policy "Insert movements" on public.stock_movements for insert to authenticated
  with check (
    public.has_inventory_permission(inventory_id, 'stock_in')
    or public.has_inventory_permission(inventory_id, 'stock_out')
    or public.has_inventory_permission(inventory_id, 'stock_adjust')
  );

drop policy if exists "Members read stock counts" on public.stock_counts;
create policy "Members read stock counts" on public.stock_counts for select to authenticated using (public.is_inventory_member(inventory_id));
drop policy if exists "Insert stock counts" on public.stock_counts;
create policy "Insert stock counts" on public.stock_counts for insert to authenticated
  with check (public.has_inventory_permission(inventory_id, 'stock_adjust'));

-- 5. Private Storage Bucket สำหรับรูปภาพสินค้า
insert into storage.buckets (id, name, public, file_size_limit)
values ('kitten-stock-images', 'kitten-stock-images', false, 5242880)
on conflict (id) do nothing;

-- 6. Atomic RPC: บันทึกความเคลื่อนไหวสต็อกพร้อมอัปเดตยอดคงเหลือแยกตามจุดจัดเก็บใน Transaction เดียว
create or replace function public.record_stock_movement(p_body jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_inv_id uuid := (p_body->>'inventoryId')::uuid;
  v_product_id uuid := (p_body->>'productId')::uuid;
  v_type text := p_body->>'type';
  v_qty_change int := (p_body->>'quantityChange')::int;
  v_req_wh_id uuid := nullif(p_body->>'warehouseId', '')::uuid;
  v_to_wh_id uuid := nullif(p_body->>'toWarehouseId', '')::uuid;
  v_unit_cost numeric := (p_body->>'unitCost')::numeric;
  v_prod_wh_id uuid;
  v_prod_bin text;
  v_total_before int;
  v_total_after int;
  v_wh_id uuid;
  v_wh_before int := 0;
  v_wh_after int := 0;
  v_transfer_qty int := 0;
  v_has_any_pws boolean := false;
  v_allow_neg boolean := false;
  v_mov_id uuid;
  v_before_logged int;
  v_after_logged int;
  v_change_logged int;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  select allow_negative_stock into v_allow_neg from public.inventories where id = v_inv_id;
  select stock_qty, warehouse_id, bin_location
    into v_total_before, v_prod_wh_id, v_prod_bin
    from public.products
    where id = v_product_id and inventory_id = v_inv_id
    for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'PRODUCT_NOT_FOUND');
  end if;

  v_wh_id := coalesce(v_req_wh_id, v_prod_wh_id);

  -- หากยังไม่มีแถวใน product_warehouse_stocks เลย แต่สินค้ามียอดตั้งต้นและมีจุดจัดเก็บหลัก ให้ seed ให้ก่อน
  select exists(
    select 1 from public.product_warehouse_stocks where product_id = v_product_id
  ) into v_has_any_pws;

  if not v_has_any_pws and v_prod_wh_id is not null and v_total_before <> 0 then
    insert into public.product_warehouse_stocks (inventory_id, product_id, warehouse_id, stock_qty, bin_location)
    values (v_inv_id, v_product_id, v_prod_wh_id, v_total_before, v_prod_bin)
    on conflict (product_id, warehouse_id) do nothing;
  end if;

  if v_type = 'TRANSFER' then
    v_transfer_qty := abs(v_qty_change);
    if v_transfer_qty <= 0 then
      return jsonb_build_object('ok', false, 'error', 'INVALID_TRANSFER_QTY');
    end if;
    if v_wh_id is null or v_to_wh_id is null or v_wh_id = v_to_wh_id then
      return jsonb_build_object('ok', false, 'error', 'INVALID_TRANSFER_WAREHOUSE');
    end if;

    select coalesce(stock_qty, 0) into v_wh_before
      from public.product_warehouse_stocks
      where product_id = v_product_id and warehouse_id = v_wh_id
      for update;
    if not found then
      v_wh_before := 0;
    end if;

    v_wh_after := v_wh_before - v_transfer_qty;
    if not v_allow_neg and v_wh_after < 0 then
      return jsonb_build_object('ok', false, 'error', 'INSUFFICIENT_STOCK');
    end if;

    insert into public.product_warehouse_stocks (inventory_id, product_id, warehouse_id, stock_qty, updated_at)
    values (v_inv_id, v_product_id, v_wh_id, v_wh_after, now())
    on conflict (product_id, warehouse_id) do update
      set stock_qty = excluded.stock_qty, updated_at = now();

    insert into public.product_warehouse_stocks (inventory_id, product_id, warehouse_id, stock_qty, updated_at)
    values (v_inv_id, v_product_id, v_to_wh_id, v_transfer_qty, now())
    on conflict (product_id, warehouse_id) do update
      set stock_qty = public.product_warehouse_stocks.stock_qty + excluded.stock_qty, updated_at = now();

    select coalesce(sum(stock_qty), 0) into v_total_after
      from public.product_warehouse_stocks
      where product_id = v_product_id;

    update public.products
      set stock_qty = v_total_after, updated_at = now()
      where id = v_product_id;

    v_before_logged := v_wh_before;
    v_after_logged := v_wh_after;
    v_change_logged := v_transfer_qty;
  else
    if v_wh_id is not null then
      select coalesce(stock_qty, 0) into v_wh_before
        from public.product_warehouse_stocks
        where product_id = v_product_id and warehouse_id = v_wh_id
        for update;
      if not found then
        v_wh_before := 0;
      end if;

      v_wh_after := v_wh_before + v_qty_change;
      if not v_allow_neg and v_wh_after < 0 then
        return jsonb_build_object('ok', false, 'error', 'INSUFFICIENT_STOCK');
      end if;

      insert into public.product_warehouse_stocks (inventory_id, product_id, warehouse_id, stock_qty, updated_at)
      values (v_inv_id, v_product_id, v_wh_id, v_wh_after, now())
      on conflict (product_id, warehouse_id) do update
        set stock_qty = excluded.stock_qty, updated_at = now();

      select coalesce(sum(stock_qty), 0) into v_total_after
        from public.product_warehouse_stocks
        where product_id = v_product_id;
    else
      v_total_after := v_total_before + v_qty_change;
      if not v_allow_neg and v_total_after < 0 then
        return jsonb_build_object('ok', false, 'error', 'INSUFFICIENT_STOCK');
      end if;
    end if;

    update public.products
      set
        stock_qty = v_total_after,
        cost_price = case
          when v_type = 'IN' and v_unit_cost is not null and v_unit_cost > 0 then v_unit_cost
          else cost_price
        end,
        updated_at = now()
      where id = v_product_id;

    v_before_logged := v_total_before;
    v_after_logged := v_total_after;
    v_change_logged := v_qty_change;
  end if;

  insert into public.stock_movements (
    inventory_id, product_id, warehouse_id, to_warehouse_id, movement_type,
    quantity_change, before_qty, after_qty, unit_cost, reference_no, note,
    movement_date, created_by
  )
  values (
    v_inv_id, v_product_id,
    v_wh_id,
    case when v_type = 'TRANSFER' then v_to_wh_id else null end,
    v_type, v_change_logged, v_before_logged, v_after_logged,
    v_unit_cost,
    p_body->>'referenceNo',
    p_body->>'note',
    coalesce((p_body->>'movementDate')::date, current_date),
    coalesce(p_body->>'createdBy', 'user')
  )
  returning id into v_mov_id;

  return jsonb_build_object(
    'ok', true,
    'movementId', v_mov_id,
    'beforeQty', v_before_logged,
    'afterQty', v_after_logged,
    'totalStockQty', v_total_after
  );
end;
$$;

-- 7. Standardized Backend Search & Pagination RPC (รองรับ SWR Smart Cache + Server-Side Pagination)
create index if not exists idx_products_inv_updated on public.products(inventory_id, updated_at desc);
create index if not exists idx_products_inv_supplier on public.products(inventory_id, supplier_id);
create index if not exists idx_movements_inv_created on public.stock_movements(inventory_id, created_at desc);
create index if not exists idx_suppliers_inv_updated on public.suppliers(inventory_id, updated_at desc);

create or replace function public.search_inventory(p_body jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_inv_id uuid := (p_body->>'inventoryId')::uuid;
  v_scope text := coalesce(p_body->>'scope', 'products');
  v_query text := lower(trim(coalesce(p_body->>'query', '')));
  v_category_raw text := trim(coalesce(p_body->'filters'->>'category', 'all'));
  v_status text := trim(coalesce(p_body->'filters'->>'status', 'all'));
  v_warehouse_raw text := trim(coalesce(p_body->'filters'->>'warehouse', 'all'));
  v_supplier_raw text := trim(coalesce(p_body->'filters'->>'supplier', 'all'));
  v_type text := trim(coalesce(p_body->'filters'->>'type', 'all'));
  v_from_date_raw text := trim(coalesce(p_body->'filters'->>'fromDate', ''));
  v_to_date_raw text := trim(coalesce(p_body->'filters'->>'toDate', ''));
  v_category_id uuid := null;
  v_warehouse_id uuid := null;
  v_supplier_id uuid := null;
  v_supplier_none boolean := false;
  v_from_date date := null;
  v_to_date date := null;
  v_page int := greatest(1, coalesce((p_body->'pagination'->>'page')::int, 1));
  v_limit int := least(100, greatest(1, coalesce((p_body->'pagination'->>'limit')::int, 25)));
  v_safe_page int := 1;
  v_offset int := 0;
  v_total_pages int := 1;
  v_rows jsonb := '[]'::jsonb;
  v_total int := 0;
  v_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_date_re constant text := '^\d{4}-\d{2}-\d{2}$';
begin
  if auth.uid() is null or not public.is_inventory_member(v_inv_id) then
    return jsonb_build_object('ok', false, 'error', jsonb_build_object('code', 'FORBIDDEN', 'message', 'Access denied'));
  end if;

  if v_category_raw <> '' and v_category_raw <> 'all' and v_category_raw ~ v_uuid_re then
    v_category_id := v_category_raw::uuid;
  end if;

  if v_warehouse_raw <> '' and v_warehouse_raw <> 'all' and v_warehouse_raw ~ v_uuid_re then
    v_warehouse_id := v_warehouse_raw::uuid;
  end if;

  if v_supplier_raw = '__none' then
    v_supplier_none := true;
  elsif v_supplier_raw <> '' and v_supplier_raw <> 'all' and v_supplier_raw ~ v_uuid_re then
    v_supplier_id := v_supplier_raw::uuid;
  end if;

  if v_from_date_raw ~ v_date_re then
    v_from_date := v_from_date_raw::date;
  end if;

  if v_to_date_raw ~ v_date_re then
    v_to_date := v_to_date_raw::date;
  end if;

  if v_scope = 'products' then
    select count(*) into v_total
    from public.products p
    left join public.product_warehouse_stocks pws
      on pws.product_id = p.id
      and v_warehouse_id is not null
      and pws.warehouse_id = v_warehouse_id
    where p.inventory_id = v_inv_id
      and (v_category_id is null or p.category_id = v_category_id)
      and (
        (not v_supplier_none and v_supplier_id is null)
        or (v_supplier_none and p.supplier_id is null)
        or (v_supplier_id is not null and p.supplier_id = v_supplier_id)
      )
      and (
        v_warehouse_id is null
        or pws.id is not null
        or p.warehouse_id = v_warehouse_id
      )
      and (
        v_query = ''
        or lower(p.name) like '%' || v_query || '%'
        or lower(p.sku) like '%' || v_query || '%'
        or lower(coalesce(p.barcode, '')) like '%' || v_query || '%'
        or lower(coalesce(p.bin_location, '')) like '%' || v_query || '%'
        or lower(coalesce(p.notes, '')) like '%' || v_query || '%'
      )
      and (
        v_status = '' or v_status = 'all'
        or (v_status = 'archived' and p.status = 'archived')
        or (
          v_status = 'out_of_stock'
          and p.status <> 'archived'
          and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) <= 0
        )
        or (
          v_status = 'low_stock'
          and p.status <> 'archived'
          and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) > 0
          and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) <= p.min_stock
        )
        or (
          v_status = 'in_stock'
          and p.status <> 'archived'
          and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) > 0
          and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) > p.min_stock
        )
      );

    v_total_pages := greatest(1, ceil(v_total::numeric / v_limit)::int);
    v_safe_page := case when v_total = 0 then 1 else least(v_page, v_total_pages) end;
    v_offset := (v_safe_page - 1) * v_limit;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows
    from (
      select
        p.id as "id",
        p.inventory_id as "inventoryId",
        p.sku as "sku",
        p.barcode as "barcode",
        p.name as "name",
        p.category_id as "categoryId",
        p.warehouse_id as "warehouseId",
        p.supplier_id as "supplierId",
        p.unit as "unit",
        p.cost_price as "costPrice",
        p.selling_price as "sellingPrice",
        p.stock_qty as "stockQty",
        p.previous_stock_qty as "previousStockQty",
        p.stock_updated_at as "stockUpdatedAt",
        p.min_stock as "minStock",
        p.bin_location as "binLocation",
        p.image_url as "imageUrl",
        p.status as "status",
        p.notes as "notes",
        p.updated_at as "updatedAt"
      from public.products p
      left join public.product_warehouse_stocks pws
        on pws.product_id = p.id
        and v_warehouse_id is not null
        and pws.warehouse_id = v_warehouse_id
      where p.inventory_id = v_inv_id
        and (v_category_id is null or p.category_id = v_category_id)
        and (
          (not v_supplier_none and v_supplier_id is null)
          or (v_supplier_none and p.supplier_id is null)
          or (v_supplier_id is not null and p.supplier_id = v_supplier_id)
        )
        and (
          v_warehouse_id is null
          or pws.id is not null
          or p.warehouse_id = v_warehouse_id
        )
        and (
          v_query = ''
          or lower(p.name) like '%' || v_query || '%'
          or lower(p.sku) like '%' || v_query || '%'
          or lower(coalesce(p.barcode, '')) like '%' || v_query || '%'
          or lower(coalesce(p.bin_location, '')) like '%' || v_query || '%'
          or lower(coalesce(p.notes, '')) like '%' || v_query || '%'
        )
        and (
          v_status = '' or v_status = 'all'
          or (v_status = 'archived' and p.status = 'archived')
          or (
            v_status = 'out_of_stock'
            and p.status <> 'archived'
            and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) <= 0
          )
          or (
            v_status = 'low_stock'
            and p.status <> 'archived'
            and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) > 0
            and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) <= p.min_stock
          )
          or (
            v_status = 'in_stock'
            and p.status <> 'archived'
            and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) > 0
            and (case when v_warehouse_id is not null then coalesce(pws.stock_qty, p.stock_qty) else p.stock_qty end) > p.min_stock
          )
        )
      order by p.updated_at desc, p.id asc
      limit v_limit offset v_offset
    ) t;

  elsif v_scope = 'movements' then
    select count(*) into v_total
    from public.stock_movements m
    left join public.products p on p.id = m.product_id
    where m.inventory_id = v_inv_id
      and (v_type = '' or v_type = 'all' or m.movement_type = v_type)
      and (v_from_date is null or m.movement_date >= v_from_date)
      and (v_to_date is null or m.movement_date <= v_to_date)
      and (
        v_query = ''
        or lower(coalesce(p.name, '')) like '%' || v_query || '%'
        or lower(coalesce(p.sku, '')) like '%' || v_query || '%'
        or lower(coalesce(m.reference_no, '')) like '%' || v_query || '%'
        or lower(coalesce(m.note, '')) like '%' || v_query || '%'
        or lower(coalesce(m.created_by, '')) like '%' || v_query || '%'
      );

    v_total_pages := greatest(1, ceil(v_total::numeric / v_limit)::int);
    v_safe_page := case when v_total = 0 then 1 else least(v_page, v_total_pages) end;
    v_offset := (v_safe_page - 1) * v_limit;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows
    from (
      select
        m.id as "id",
        m.inventory_id as "inventoryId",
        m.product_id as "productId",
        m.warehouse_id as "warehouseId",
        m.to_warehouse_id as "toWarehouseId",
        m.movement_type as "type",
        m.quantity_change as "quantityChange",
        m.before_qty as "beforeQty",
        m.after_qty as "afterQty",
        m.unit_cost as "unitCost",
        m.reference_no as "referenceNo",
        m.note as "note",
        m.movement_date as "movementDate",
        m.created_by as "createdBy",
        m.created_at as "createdAt"
      from public.stock_movements m
      left join public.products p on p.id = m.product_id
      where m.inventory_id = v_inv_id
        and (v_type = '' or v_type = 'all' or m.movement_type = v_type)
        and (v_from_date is null or m.movement_date >= v_from_date)
        and (v_to_date is null or m.movement_date <= v_to_date)
        and (
          v_query = ''
          or lower(coalesce(p.name, '')) like '%' || v_query || '%'
          or lower(coalesce(p.sku, '')) like '%' || v_query || '%'
          or lower(coalesce(m.reference_no, '')) like '%' || v_query || '%'
          or lower(coalesce(m.note, '')) like '%' || v_query || '%'
          or lower(coalesce(m.created_by, '')) like '%' || v_query || '%'
        )
      order by m.created_at desc, m.id asc
      limit v_limit offset v_offset
    ) t;

  elsif v_scope = 'suppliers' then
    select count(*) into v_total
    from public.suppliers s
    where s.inventory_id = v_inv_id
      and (
        v_query = ''
        or lower(s.name) like '%' || v_query || '%'
        or lower(coalesce(s.contact_name, '')) like '%' || v_query || '%'
        or lower(coalesce(s.phone, '')) like '%' || v_query || '%'
        or lower(coalesce(s.line_id, '')) like '%' || v_query || '%'
        or lower(coalesce(s.email, '')) like '%' || v_query || '%'
      );

    v_total_pages := greatest(1, ceil(v_total::numeric / v_limit)::int);
    v_safe_page := case when v_total = 0 then 1 else least(v_page, v_total_pages) end;
    v_offset := (v_safe_page - 1) * v_limit;

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows
    from (
      select
        s.id as "id",
        s.inventory_id as "inventoryId",
        s.name as "name",
        s.contact_name as "contactName",
        s.phone as "phone",
        s.line_id as "lineId",
        s.email as "email",
        s.lead_time_days as "leadTimeDays",
        s.notes as "notes",
        s.updated_at as "updatedAt"
      from public.suppliers s
      where s.inventory_id = v_inv_id
        and (
          v_query = ''
          or lower(s.name) like '%' || v_query || '%'
          or lower(coalesce(s.contact_name, '')) like '%' || v_query || '%'
          or lower(coalesce(s.phone, '')) like '%' || v_query || '%'
          or lower(coalesce(s.line_id, '')) like '%' || v_query || '%'
          or lower(coalesce(s.email, '')) like '%' || v_query || '%'
        )
      order by s.updated_at desc, s.id asc
      limit v_limit offset v_offset
    ) t;
  end if;

  return jsonb_build_object(
    'ok', true,
    'meta', jsonb_build_object(
      'scope', v_scope,
      'query', v_query,
      'total', v_total,
      'page', v_safe_page,
      'limit', v_limit,
      'totalPages', v_total_pages,
      'source', 'supabase_rpc'
    ),
    'data', v_rows
  );
end;
$$;

-- 8. ระบบเชิญสมาชิกเข้าคลัง (Direct Username Invitations + Invite Codes + Rate Limit)
create table if not exists public.inventory_invite_codes (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  code text not null unique,
  label text,
  role text not null check (role in ('manager', 'staff', 'viewer')),
  permissions jsonb not null default '{}'::jsonb,
  expires_at timestamptz,
  max_uses int check (max_uses is null or max_uses >= 1),
  use_count int not null default 0,
  require_approval boolean not null default false,
  revoked_at timestamptz,
  created_by_user_id uuid not null references auth.users(id) on delete cascade,
  created_by_username text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_invite_codes_inventory
  on public.inventory_invite_codes(inventory_id, created_at desc);

create table if not exists public.inventory_invitations (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  kind text not null check (kind in ('direct', 'code_request')),
  invitee_user_id uuid not null references auth.users(id) on delete cascade,
  invitee_username text not null,
  role text not null check (role in ('manager', 'staff', 'viewer')),
  permissions jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'revoked', 'expired', 'rejected')),
  invite_code_id uuid references public.inventory_invite_codes(id) on delete set null,
  message text,
  invited_by_user_id uuid not null references auth.users(id) on delete cascade,
  invited_by_username text not null,
  expires_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_invitation_pending
  on public.inventory_invitations (inventory_id, invitee_user_id)
  where status = 'pending';

create index if not exists idx_invitations_inventory_status
  on public.inventory_invitations(inventory_id, status, created_at desc);

create index if not exists idx_invitations_invitee_status
  on public.inventory_invitations(invitee_user_id, status, created_at desc);

create table if not exists public.inventory_invite_redemptions (
  id uuid primary key default gen_random_uuid(),
  invite_code_id uuid not null references public.inventory_invite_codes(id) on delete cascade,
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  result text not null check (result in ('joined', 'pending_approval')),
  created_at timestamptz not null default now(),
  unique (invite_code_id, user_id)
);

create index if not exists idx_invite_redemptions_code
  on public.inventory_invite_redemptions(invite_code_id, created_at desc);

create table if not exists public.invite_code_attempts (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  success boolean not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_invite_attempts_user_time
  on public.invite_code_attempts(user_id, created_at desc);

alter table public.inventory_invite_codes enable row level security;
alter table public.inventory_invitations enable row level security;
alter table public.inventory_invite_redemptions enable row level security;
alter table public.invite_code_attempts enable row level security;

drop policy if exists "Managers read invite codes" on public.inventory_invite_codes;
create policy "Managers read invite codes"
  on public.inventory_invite_codes for select to authenticated
  using (public.has_inventory_permission(inventory_id, 'manage_members'));

drop policy if exists "Managers or invitee read invitations" on public.inventory_invitations;
create policy "Managers or invitee read invitations"
  on public.inventory_invitations for select to authenticated
  using (
    public.has_inventory_permission(inventory_id, 'manage_members')
    or invitee_user_id = auth.uid()
  );

drop policy if exists "Managers read invite redemptions" on public.inventory_invite_redemptions;
create policy "Managers read invite redemptions"
  on public.inventory_invite_redemptions for select to authenticated
  using (public.has_inventory_permission(inventory_id, 'manage_members'));

-- Migration ข้อมูลเดิม (inventory_members ที่ status = 'invited') แบบ Idempotent
do $$
declare
  m record;
  v_profile_id uuid;
  v_profile_username text;
  v_inviter_id uuid;
  v_inviter_username text;
begin
  for m in
    select im.*, i.owner_id, i.owner_username
    from public.inventory_members im
    join public.inventories i on i.id = im.inventory_id
    where im.status = 'invited'
  loop
    select id, username into v_profile_id, v_profile_username
    from public.profiles
    where lower(username) = lower(m.username)
    limit 1;

    if v_profile_id is not null and m.role in ('manager', 'staff', 'viewer') then
      select id, username into v_inviter_id, v_inviter_username
      from public.profiles
      where lower(username) = lower(m.invited_by)
      limit 1;

      insert into public.inventory_invitations (
        inventory_id, kind, invitee_user_id, invitee_username,
        role, permissions, status, invited_by_user_id, invited_by_username,
        expires_at, created_at
      )
      values (
        m.inventory_id, 'direct', v_profile_id, v_profile_username,
        m.role, m.permissions, 'pending',
        coalesce(v_inviter_id, m.owner_id),
        coalesce(v_inviter_username, m.invited_by, m.owner_username),
        now() + interval '7 days',
        m.joined_at
      )
      on conflict (inventory_id, invitee_user_id) where status = 'pending' do nothing;
    end if;

    delete from public.inventory_members where id = m.id;
  end loop;
end $$;

-- Helper functions สำหรับระบบเชิญ
create or replace function public._normalize_invite_code(p_raw text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_clean text;
begin
  v_clean := regexp_replace(upper(trim(coalesce(p_raw, ''))), '[\s-]+', '', 'g');
  if v_clean ~ '^KTN[ABCDEFGHJKMNPQRSTVWXYZ23456789]{8}$' then
    return v_clean;
  elsif v_clean ~ '^[ABCDEFGHJKMNPQRSTVWXYZ23456789]{8}$' then
    return 'KTN' || v_clean;
  end if;
  return null;
end;
$$;

create or replace function public._format_invite_code(p_norm text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_norm is null or length(p_norm) <> 11 then p_norm
    else substr(p_norm, 1, 3) || '-' || substr(p_norm, 4, 4) || '-' || substr(p_norm, 8, 4)
  end;
$$;

create or replace function public._generate_invite_code()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  v_bytes bytea;
  v_code text;
  i int;
begin
  loop
    v_bytes := gen_random_bytes(8);
    v_code := 'KTN';
    for i in 0..7 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 30) + 1, 1);
    end loop;
    exit when not exists (
      select 1 from public.inventory_invite_codes where code = v_code
    );
  end loop;
  return v_code;
end;
$$;

create or replace function public._sanitize_permissions(p_perms jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'view_cost_price', coalesce((p_perms->>'view_cost_price')::boolean, false),
    'manage_products', coalesce((p_perms->>'manage_products')::boolean, false),
    'stock_in', coalesce((p_perms->>'stock_in')::boolean, false),
    'stock_out', coalesce((p_perms->>'stock_out')::boolean, false),
    'stock_adjust', coalesce((p_perms->>'stock_adjust')::boolean, false),
    'manage_categories', coalesce((p_perms->>'manage_categories')::boolean, false),
    'manage_suppliers', coalesce((p_perms->>'manage_suppliers')::boolean, false),
    'export_data', coalesce((p_perms->>'export_data')::boolean, false),
    'manage_members', coalesce((p_perms->>'manage_members')::boolean, false),
    'manage_settings', coalesce((p_perms->>'manage_settings')::boolean, false)
  );
$$;

create or replace function public._validate_invite_grant(
  p_inventory_id uuid,
  p_role text,
  p_perms jsonb
)
returns text
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_owner boolean := false;
  v_actor_perms jsonb := '{}'::jsonb;
  v_key text;
  v_keys text[] := array[
    'view_cost_price', 'manage_products', 'stock_in', 'stock_out',
    'stock_adjust', 'manage_categories', 'manage_suppliers',
    'export_data', 'manage_members', 'manage_settings'
  ];
begin
  if v_uid is null then
    return 'UNAUTHORIZED';
  end if;

  if not public.has_inventory_permission(p_inventory_id, 'manage_members') then
    return 'FORBIDDEN';
  end if;

  if p_role not in ('manager', 'staff', 'viewer') then
    return 'ROLE_NOT_ALLOWED';
  end if;

  select exists (
    select 1 from public.inventories where id = p_inventory_id and owner_id = v_uid
  ) or exists (
    select 1 from public.inventory_members
    where inventory_id = p_inventory_id and user_id = v_uid and role = 'owner'
  ) into v_is_owner;

  if not v_is_owner then
    if p_role = 'manager' then
      return 'ROLE_NOT_ALLOWED';
    end if;

    select coalesce(permissions, '{}'::jsonb) into v_actor_perms
    from public.inventory_members
    where inventory_id = p_inventory_id and user_id = v_uid
    limit 1;

    foreach v_key in array v_keys loop
      if coalesce((p_perms->>v_key)::boolean, false) = true
         and coalesce((v_actor_perms->>v_key)::boolean, false) = false then
        return 'PERMISSION_CEILING';
      end if;
    end loop;
  end if;

  return null;
end;
$$;

create or replace function public._compute_invite_expiry(p_expiry jsonb)
returns timestamptz
language plpgsql
volatile
set search_path = public
as $$
declare
  v_val int;
  v_unit text;
  v_mins int;
begin
  if p_expiry is null or jsonb_typeof(p_expiry) = 'null' then
    return null;
  end if;

  v_val := (p_expiry->>'value')::int;
  v_unit := p_expiry->>'unit';

  if v_val is null or v_val <= 0 or v_unit not in ('minutes', 'hours', 'days') then
    raise exception 'INVALID_EXPIRY';
  end if;

  v_mins := case v_unit
    when 'minutes' then v_val
    when 'hours' then v_val * 60
    when 'days' then v_val * 1440
  end;

  if v_mins < 5 or v_mins > 129600 then
    raise exception 'INVALID_EXPIRY';
  end if;

  return now() + make_interval(mins => v_mins);
end;
$$;

create or replace function public._check_invite_rate_limit(p_user_id uuid)
returns int
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_count int;
  v_oldest timestamptz;
begin
  select count(*), min(created_at)
  into v_count, v_oldest
  from public.invite_code_attempts
  where user_id = p_user_id
    and success = false
    and created_at >= now() - interval '15 minutes';

  if v_count >= 10 and v_oldest is not null then
    return greatest(1, ceil(extract(epoch from (v_oldest + interval '15 minutes' - now())))::int);
  end if;

  return 0;
end;
$$;

-- RPC 1: ค้นหาผู้ใช้ที่เชิญได้สำหรับ Autocomplete
create or replace function public.search_invitable_users(p_inventory_id uuid, p_query text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_q text;
  v_rows jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  if not public.has_inventory_permission(p_inventory_id, 'manage_members') then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  v_q := regexp_replace(lower(trim(coalesce(p_query, ''))), '^@+', '');
  if length(v_q) < 2 then
    return jsonb_build_object('ok', true, 'data', '[]'::jsonb);
  end if;

  -- Lazy expiry สำหรับคำเชิญที่หมดอายุแล้วในคลังนี้
  update public.inventory_invitations
    set status = 'expired'
    where inventory_id = p_inventory_id
      and status = 'pending'
      and expires_at is not null
      and expires_at <= now();

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows
  from (
    select
      p.id as "userId",
      p.username as "username",
      p.display_name as "displayName",
      case
        when p.id = v_uid then 'self'
        when exists (
          select 1 from public.inventory_members im
          where im.inventory_id = p_inventory_id
            and (im.user_id = p.id or lower(im.username) = lower(p.username))
            and im.status = 'active'
        ) or exists (
          select 1 from public.inventories inv
          where inv.id = p_inventory_id and inv.owner_id = p.id
        ) then 'already_member'
        when exists (
          select 1 from public.inventory_invitations ii
          where ii.inventory_id = p_inventory_id
            and ii.invitee_user_id = p.id
            and ii.status = 'pending'
        ) then 'pending_invite'
        else 'available'
      end as "state"
    from public.profiles p
    where lower(p.username) like '%' || v_q || '%'
       or lower(coalesce(p.display_name, '')) like '%' || v_q || '%'
    order by
      case when lower(p.username) like v_q || '%' then 0 else 1 end,
      p.username asc
    limit 8
  ) t;

  return jsonb_build_object('ok', true, 'data', v_rows);
end;
$$;

-- RPC 2: เชิญสมาชิกตรงด้วย @username
create or replace function public.invite_member_by_username(p_body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_inv_id uuid := (p_body->>'inventoryId')::uuid;
  v_raw_username text := coalesce(p_body->>'username', '');
  v_clean_username text;
  v_role text := p_body->>'role';
  v_perms jsonb := public._sanitize_permissions(coalesce(p_body->'permissions', '{}'::jsonb));
  v_msg text := nullif(left(trim(coalesce(p_body->>'message', '')), 200), '');
  v_exp_days int := greatest(1, least(90, coalesce((p_body->>'expiresInDays')::int, 7)));
  v_err text;
  v_target record;
  v_actor_username text;
  v_inv record;
begin
  v_err := public._validate_invite_grant(v_inv_id, v_role, v_perms);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;

  v_clean_username := regexp_replace(lower(trim(v_raw_username)), '^@+', '');
  select id, username, display_name into v_target
  from public.profiles
  where lower(username) = v_clean_username
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'USER_NOT_FOUND');
  end if;

  if v_target.id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'CANNOT_INVITE_SELF');
  end if;

  if exists (
    select 1 from public.inventories where id = v_inv_id and owner_id = v_target.id
  ) or exists (
    select 1 from public.inventory_members
    where inventory_id = v_inv_id
      and (user_id = v_target.id or lower(username) = lower(v_target.username))
      and status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'error', 'ALREADY_MEMBER');
  end if;

  update public.inventory_invitations
    set status = 'expired'
    where inventory_id = v_inv_id
      and invitee_user_id = v_target.id
      and status = 'pending'
      and expires_at is not null
      and expires_at <= now();

  if exists (
    select 1 from public.inventory_invitations
    where inventory_id = v_inv_id
      and invitee_user_id = v_target.id
      and status = 'pending'
  ) then
    return jsonb_build_object('ok', false, 'error', 'ALREADY_INVITED');
  end if;

  select username into v_actor_username from public.profiles where id = v_uid;

  insert into public.inventory_invitations (
    inventory_id, kind, invitee_user_id, invitee_username,
    role, permissions, status, message,
    invited_by_user_id, invited_by_username, expires_at
  )
  values (
    v_inv_id, 'direct', v_target.id, v_target.username,
    v_role, v_perms, 'pending', v_msg,
    v_uid, coalesce(v_actor_username, 'user'),
    now() + make_interval(days => v_exp_days)
  )
  returning * into v_inv;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_inv.id,
      'inventoryId', v_inv.inventory_id,
      'kind', v_inv.kind,
      'inviteeUserId', v_inv.invitee_user_id,
      'inviteeUsername', v_inv.invitee_username,
      'role', v_inv.role,
      'permissions', v_inv.permissions,
      'status', v_inv.status,
      'message', v_inv.message,
      'invitedByUsername', v_inv.invited_by_username,
      'expiresAt', v_inv.expires_at,
      'createdAt', v_inv.created_at
    )
  );
end;
$$;

-- RPC 3: ผู้ถูกเชิญตอบรับ / ปฏิเสธคำเชิญ
create or replace function public.respond_invitation(p_invitation_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_inv record;
  v_display_name text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  select * into v_inv
  from public.inventory_invitations
  where id = p_invitation_id
  for update;

  if not found or v_inv.invitee_user_id <> v_uid or v_inv.kind <> 'direct' then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  if v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'INVITATION_NOT_PENDING');
  end if;

  if v_inv.expires_at is not null and v_inv.expires_at <= now() then
    update public.inventory_invitations
      set status = 'expired', responded_at = now()
      where id = v_inv.id;
    return jsonb_build_object('ok', false, 'error', 'INVITATION_EXPIRED');
  end if;

  if p_accept then
    select display_name into v_display_name from public.profiles where id = v_uid;

    insert into public.inventory_members (
      inventory_id, user_id, username, display_name, role, permissions, status, invited_by, joined_at
    )
    values (
      v_inv.inventory_id, v_uid, lower(v_inv.invitee_username),
      coalesce(v_display_name, v_inv.invitee_username),
      v_inv.role, v_inv.permissions, 'active', v_inv.invited_by_username, now()
    )
    on conflict (inventory_id, username) do update
      set user_id = excluded.user_id,
          display_name = coalesce(excluded.display_name, public.inventory_members.display_name),
          role = excluded.role,
          permissions = excluded.permissions,
          status = 'active',
          invited_by = excluded.invited_by,
          joined_at = now();

    update public.inventory_invitations
      set status = 'accepted', responded_at = now()
      where id = v_inv.id;

    return jsonb_build_object('ok', true, 'inventoryId', v_inv.inventory_id, 'accepted', true);
  else
    update public.inventory_invitations
      set status = 'declined', responded_at = now()
      where id = v_inv.id;

    return jsonb_build_object('ok', true, 'inventoryId', v_inv.inventory_id, 'accepted', false);
  end if;
end;
$$;

-- RPC 4: สร้างโค้ดเชิญ
create or replace function public.create_invite_code(p_body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_inv_id uuid := (p_body->>'inventoryId')::uuid;
  v_role text := p_body->>'role';
  v_perms jsonb := public._sanitize_permissions(coalesce(p_body->'permissions', '{}'::jsonb));
  v_max_uses int := case
    when p_body->'maxUses' is null or jsonb_typeof(p_body->'maxUses') = 'null' then null
    else (p_body->>'maxUses')::int
  end;
  v_require_approval boolean := coalesce((p_body->>'requireApproval')::boolean, false);
  v_label text := nullif(left(trim(coalesce(p_body->>'label', '')), 60), '');
  v_expires_at timestamptz;
  v_active_count int;
  v_err text;
  v_code text;
  v_actor_username text;
  v_row record;
begin
  v_err := public._validate_invite_grant(v_inv_id, v_role, v_perms);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;

  if v_max_uses is not null and (v_max_uses < 1 or v_max_uses > 500) then
    return jsonb_build_object('ok', false, 'error', 'INVALID_FORMAT');
  end if;

  select count(*) into v_active_count
  from public.inventory_invite_codes
  where inventory_id = v_inv_id
    and revoked_at is null
    and (expires_at is null or expires_at > now())
    and (max_uses is null or use_count < max_uses);

  if v_active_count >= 20 then
    return jsonb_build_object('ok', false, 'error', 'CODE_LIMIT_REACHED');
  end if;

  begin
    v_expires_at := public._compute_invite_expiry(p_body->'expiry');
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'INVALID_FORMAT');
  end;

  v_code := public._generate_invite_code();
  select username into v_actor_username from public.profiles where id = v_uid;

  insert into public.inventory_invite_codes (
    inventory_id, code, label, role, permissions,
    expires_at, max_uses, require_approval,
    created_by_user_id, created_by_username
  )
  values (
    v_inv_id, v_code, v_label, v_role, v_perms,
    v_expires_at, v_max_uses, v_require_approval,
    v_uid, coalesce(v_actor_username, 'user')
  )
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_row.id,
      'inventoryId', v_row.inventory_id,
      'code', public._format_invite_code(v_row.code),
      'label', v_row.label,
      'role', v_row.role,
      'permissions', v_row.permissions,
      'expiresAt', v_row.expires_at,
      'maxUses', v_row.max_uses,
      'useCount', v_row.use_count,
      'requireApproval', v_row.require_approval,
      'status', 'active',
      'createdByUsername', v_row.created_by_username,
      'createdAt', v_row.created_at
    )
  );
end;
$$;

-- RPC 5: แก้ไขโค้ดเชิญ (ไม่ให้แก้ role / permissions หลังสร้าง)
create or replace function public.update_invite_code(p_body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code_id uuid := (p_body->>'codeId')::uuid;
  v_row record;
  v_new_label text;
  v_new_expires timestamptz;
  v_new_max_uses int;
  v_new_req boolean;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  select * into v_row
  from public.inventory_invite_codes
  where id = v_code_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'CODE_NOT_FOUND');
  end if;

  if not public.has_inventory_permission(v_row.inventory_id, 'manage_members') then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  if v_row.revoked_at is not null then
    return jsonb_build_object('ok', false, 'error', 'CODE_REVOKED');
  end if;

  v_new_label := case
    when p_body ? 'label' then nullif(left(trim(coalesce(p_body->>'label', '')), 60), '')
    else v_row.label
  end;

  if p_body ? 'expiry' then
    begin
      v_new_expires := public._compute_invite_expiry(p_body->'expiry');
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'INVALID_FORMAT');
    end;
  else
    v_new_expires := v_row.expires_at;
  end if;

  if p_body ? 'maxUses' then
    if p_body->'maxUses' is null or jsonb_typeof(p_body->'maxUses') = 'null' then
      v_new_max_uses := null;
    else
      v_new_max_uses := (p_body->>'maxUses')::int;
      if v_new_max_uses < greatest(1, v_row.use_count) or v_new_max_uses > 500 then
        return jsonb_build_object('ok', false, 'error', 'INVALID_FORMAT');
      end if;
    end if;
  else
    v_new_max_uses := v_row.max_uses;
  end if;

  v_new_req := case
    when p_body ? 'requireApproval' then coalesce((p_body->>'requireApproval')::boolean, false)
    else v_row.require_approval
  end;

  update public.inventory_invite_codes
    set label = v_new_label,
        expires_at = v_new_expires,
        max_uses = v_new_max_uses,
        require_approval = v_new_req
    where id = v_row.id
    returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'id', v_row.id,
      'inventoryId', v_row.inventory_id,
      'code', public._format_invite_code(v_row.code),
      'label', v_row.label,
      'role', v_row.role,
      'permissions', v_row.permissions,
      'expiresAt', v_row.expires_at,
      'maxUses', v_row.max_uses,
      'useCount', v_row.use_count,
      'requireApproval', v_row.require_approval,
      'createdByUsername', v_row.created_by_username,
      'createdAt', v_row.created_at,
      'revokedAt', v_row.revoked_at
    )
  );
end;
$$;

-- RPC 6: ยกเลิกโค้ดเชิญ
create or replace function public.revoke_invite_code(p_code_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  select * into v_row from public.inventory_invite_codes where id = p_code_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'CODE_NOT_FOUND');
  end if;

  if not public.has_inventory_permission(v_row.inventory_id, 'manage_members') then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  update public.inventory_invite_codes
    set revoked_at = coalesce(revoked_at, now())
    where id = p_code_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- RPC 7: ตรวจสอบตัวอย่างโค้ดเชิญก่อนเข้าร่วม (ไม่เพิ่ม use_count)
create or replace function public.preview_invite_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text;
  v_retry int;
  v_code record;
  v_inv record;
  v_member_count int;
  v_already_member boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  v_norm := public._normalize_invite_code(p_code);
  if v_norm is null then
    return jsonb_build_object('ok', false, 'error', 'INVALID_FORMAT');
  end if;

  v_retry := public._check_invite_rate_limit(v_uid);
  if v_retry > 0 then
    return jsonb_build_object('ok', false, 'error', 'RATE_LIMITED', 'retryAfterSeconds', v_retry);
  end if;

  select * into v_code from public.inventory_invite_codes where code = v_norm;
  if not found then
    insert into public.invite_code_attempts (user_id, success) values (v_uid, false);
    return jsonb_build_object('ok', false, 'error', 'CODE_NOT_FOUND');
  end if;

  if v_code.revoked_at is not null then
    return jsonb_build_object('ok', false, 'error', 'CODE_REVOKED');
  end if;

  if v_code.expires_at is not null and v_code.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'CODE_EXPIRED');
  end if;

  if v_code.max_uses is not null and v_code.use_count >= v_code.max_uses then
    return jsonb_build_object('ok', false, 'error', 'CODE_EXHAUSTED');
  end if;

  select id, name, code, owner_id, owner_username into v_inv
  from public.inventories
  where id = v_code.inventory_id;

  select count(*) into v_member_count
  from public.inventory_members
  where inventory_id = v_code.inventory_id and status = 'active';

  v_already_member := (v_inv.owner_id = v_uid) or exists (
    select 1 from public.inventory_members
    where inventory_id = v_code.inventory_id and user_id = v_uid and status = 'active'
  );

  return jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'inventoryId', v_inv.id,
      'inventoryName', v_inv.name,
      'inventoryCode', v_inv.code,
      'ownerUsername', v_inv.owner_username,
      'memberCount', greatest(1, v_member_count),
      'role', v_code.role,
      'permissions', v_code.permissions,
      'requireApproval', v_code.require_approval,
      'expiresAt', v_code.expires_at,
      'alreadyMember', v_already_member
    )
  );
end;
$$;

-- RPC 8: ใช้โค้ดเชิญเข้าร่วมคลัง (Atomic Transaction เดียว พร้อม FOR UPDATE + Rate Limit)
create or replace function public.redeem_invite_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text;
  v_retry int;
  v_code record;
  v_inv record;
  v_profile record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  v_norm := public._normalize_invite_code(p_code);
  if v_norm is null then
    return jsonb_build_object('ok', false, 'error', 'INVALID_FORMAT');
  end if;

  v_retry := public._check_invite_rate_limit(v_uid);
  if v_retry > 0 then
    return jsonb_build_object('ok', false, 'error', 'RATE_LIMITED', 'retryAfterSeconds', v_retry);
  end if;

  select * into v_code
  from public.inventory_invite_codes
  where code = v_norm
  for update;

  if not found then
    insert into public.invite_code_attempts (user_id, success) values (v_uid, false);
    return jsonb_build_object('ok', false, 'error', 'CODE_NOT_FOUND');
  end if;

  if v_code.revoked_at is not null then
    return jsonb_build_object('ok', false, 'error', 'CODE_REVOKED');
  end if;

  if v_code.expires_at is not null and v_code.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'CODE_EXPIRED');
  end if;

  if v_code.max_uses is not null and v_code.use_count >= v_code.max_uses then
    return jsonb_build_object('ok', false, 'error', 'CODE_EXHAUSTED');
  end if;

  select id, name, owner_id into v_inv
  from public.inventories
  where id = v_code.inventory_id;

  select id, username, display_name into v_profile
  from public.profiles
  where id = v_uid;

  if v_inv.owner_id = v_uid or exists (
    select 1 from public.inventory_members
    where inventory_id = v_code.inventory_id
      and (user_id = v_uid or (v_profile.username is not null and lower(username) = lower(v_profile.username)))
      and status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'error', 'ALREADY_MEMBER', 'inventoryId', v_code.inventory_id);
  end if;

  if exists (
    select 1 from public.inventory_invite_redemptions
    where invite_code_id = v_code.id and user_id = v_uid
  ) then
    return jsonb_build_object('ok', false, 'error', 'ALREADY_REQUESTED', 'inventoryId', v_code.inventory_id);
  end if;

  update public.inventory_invitations
    set status = 'expired'
    where inventory_id = v_code.inventory_id
      and invitee_user_id = v_uid
      and status = 'pending'
      and expires_at is not null
      and expires_at <= now();

  if exists (
    select 1 from public.inventory_invitations
    where inventory_id = v_code.inventory_id
      and invitee_user_id = v_uid
      and status = 'pending'
      and kind = 'code_request'
  ) then
    return jsonb_build_object('ok', false, 'error', 'ALREADY_REQUESTED', 'inventoryId', v_code.inventory_id);
  end if;

  if v_code.require_approval then
    -- หากมีคำเชิญ direct pending ของคนเดียวกันในคลังนี้ให้ปิดก่อนเพื่อเลี่ยง unique pending conflict
    update public.inventory_invitations
      set status = 'revoked', responded_at = now()
      where inventory_id = v_code.inventory_id
        and invitee_user_id = v_uid
        and status = 'pending';

    insert into public.inventory_invitations (
      inventory_id, kind, invitee_user_id, invitee_username,
      role, permissions, status, invite_code_id,
      invited_by_user_id, invited_by_username, expires_at
    )
    values (
      v_code.inventory_id, 'code_request', v_uid, coalesce(v_profile.username, 'user'),
      v_code.role, v_code.permissions, 'pending', v_code.id,
      v_code.created_by_user_id, v_code.created_by_username, v_code.expires_at
    );

    insert into public.inventory_invite_redemptions (
      invite_code_id, inventory_id, user_id, username, result
    )
    values (
      v_code.id, v_code.inventory_id, v_uid, coalesce(v_profile.username, 'user'), 'pending_approval'
    );

    update public.inventory_invite_codes
      set use_count = use_count + 1
      where id = v_code.id;

    insert into public.invite_code_attempts (user_id, success) values (v_uid, true);

    return jsonb_build_object(
      'ok', true,
      'result', 'pending_approval',
      'inventoryId', v_code.inventory_id,
      'inventoryName', v_inv.name
    );
  else
    insert into public.inventory_members (
      inventory_id, user_id, username, display_name, role, permissions, status, invited_by, joined_at
    )
    values (
      v_code.inventory_id, v_uid, lower(coalesce(v_profile.username, 'user')),
      coalesce(v_profile.display_name, v_profile.username, 'user'),
      v_code.role, v_code.permissions, 'active', v_code.created_by_username, now()
    )
    on conflict (inventory_id, username) do update
      set user_id = excluded.user_id,
          display_name = coalesce(excluded.display_name, public.inventory_members.display_name),
          role = excluded.role,
          permissions = excluded.permissions,
          status = 'active',
          invited_by = excluded.invited_by,
          joined_at = now();

    insert into public.inventory_invite_redemptions (
      invite_code_id, inventory_id, user_id, username, result
    )
    values (
      v_code.id, v_code.inventory_id, v_uid, coalesce(v_profile.username, 'user'), 'joined'
    );

    update public.inventory_invite_codes
      set use_count = use_count + 1
      where id = v_code.id;

    insert into public.invite_code_attempts (user_id, success) values (v_uid, true);

    return jsonb_build_object(
      'ok', true,
      'result', 'joined',
      'inventoryId', v_code.inventory_id,
      'inventoryName', v_inv.name
    );
  end if;
end;
$$;

-- RPC 9: ผู้จัดการอนุมัติ / ปฏิเสธคำขอเข้าคลังจากโค้ด
create or replace function public.review_join_request(p_invitation_id uuid, p_approve boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_inv record;
  v_display_name text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  select * into v_inv
  from public.inventory_invitations
  where id = p_invitation_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'INVITATION_NOT_PENDING');
  end if;

  if not public.has_inventory_permission(v_inv.inventory_id, 'manage_members') then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  if v_inv.kind <> 'code_request' or v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'INVITATION_NOT_PENDING');
  end if;

  if p_approve then
    select display_name into v_display_name from public.profiles where id = v_inv.invitee_user_id;

    insert into public.inventory_members (
      inventory_id, user_id, username, display_name, role, permissions, status, invited_by, joined_at
    )
    values (
      v_inv.inventory_id, v_inv.invitee_user_id, lower(v_inv.invitee_username),
      coalesce(v_display_name, v_inv.invitee_username),
      v_inv.role, v_inv.permissions, 'active', v_inv.invited_by_username, now()
    )
    on conflict (inventory_id, username) do update
      set user_id = excluded.user_id,
          display_name = coalesce(excluded.display_name, public.inventory_members.display_name),
          role = excluded.role,
          permissions = excluded.permissions,
          status = 'active',
          invited_by = excluded.invited_by,
          joined_at = now();

    update public.inventory_invitations
      set status = 'accepted', responded_at = now()
      where id = v_inv.id;
  else
    update public.inventory_invitations
      set status = 'rejected', responded_at = now()
      where id = v_inv.id;
  end if;

  return jsonb_build_object('ok', true, 'approved', p_approve);
end;
$$;

-- RPC 10: ยกเลิกคำเชิญตรงที่ยัง pending
create or replace function public.revoke_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_inv record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  select * into v_inv
  from public.inventory_invitations
  where id = p_invitation_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'INVITATION_NOT_PENDING');
  end if;

  if not public.has_inventory_permission(v_inv.inventory_id, 'manage_members') then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  if v_inv.kind <> 'direct' or v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'error', 'INVITATION_NOT_PENDING');
  end if;

  update public.inventory_invitations
    set status = 'revoked', responded_at = now()
    where id = v_inv.id;

  return jsonb_build_object('ok', true);
end;
$$;

-- RPC 11: ดึงรายการคำเชิญตรงที่รอผู้ใช้นี้ตอบรับ
create or replace function public.list_my_pending_invitations()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rows jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  update public.inventory_invitations
    set status = 'expired'
    where invitee_user_id = v_uid
      and status = 'pending'
      and expires_at is not null
      and expires_at <= now();

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows
  from (
    select
      ii.id as "id",
      ii.inventory_id as "inventoryId",
      inv.name as "inventoryName",
      inv.code as "inventoryCode",
      ii.kind as "kind",
      ii.invitee_user_id as "inviteeUserId",
      ii.invitee_username as "inviteeUsername",
      ii.role as "role",
      ii.permissions as "permissions",
      ii.status as "status",
      ii.invite_code_id as "inviteCodeId",
      ii.message as "message",
      ii.invited_by_username as "invitedByUsername",
      ii.expires_at as "expiresAt",
      ii.responded_at as "respondedAt",
      ii.created_at as "createdAt"
    from public.inventory_invitations ii
    join public.inventories inv on inv.id = ii.inventory_id
    where ii.invitee_user_id = v_uid
      and ii.kind = 'direct'
      and ii.status = 'pending'
    order by ii.created_at desc
  ) t;

  return jsonb_build_object('ok', true, 'data', v_rows);
end;
$$;

-- RPC 12: อัปเดตบทบาทและสิทธิ์ของสมาชิก (ตรวจ Permission Ceiling + ห้ามแก้ Owner)
create or replace function public.update_member_permissions(
  p_member_id uuid,
  p_role text,
  p_permissions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target record;
  v_perms jsonb := public._sanitize_permissions(coalesce(p_permissions, '{}'::jsonb));
  v_err text;
  v_is_actor_owner boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  end if;

  select * into v_target
  from public.inventory_members
  where id = p_member_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  if v_target.role = 'owner' then
    return jsonb_build_object('ok', false, 'error', 'ROLE_NOT_ALLOWED');
  end if;

  select exists (
    select 1 from public.inventories where id = v_target.inventory_id and owner_id = v_uid
  ) or exists (
    select 1 from public.inventory_members
    where inventory_id = v_target.inventory_id and user_id = v_uid and role = 'owner'
  ) into v_is_actor_owner;

  if not v_is_actor_owner and v_target.role = 'manager' then
    return jsonb_build_object('ok', false, 'error', 'ROLE_NOT_ALLOWED');
  end if;

  v_err := public._validate_invite_grant(v_target.inventory_id, p_role, v_perms);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;

  update public.inventory_members
    set role = p_role,
        permissions = v_perms
    where id = p_member_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- 9. เปิด Supabase Realtime Publication สำหรับทุกตารางหลัก
do $$
declare
  t text;
  tables text[] := array[
    'inventories',
    'inventory_members',
    'inventory_invitations',
    'inventory_invite_codes',
    'inventory_invite_redemptions',
    'categories',
    'warehouses',
    'suppliers',
    'products',
    'product_warehouse_stocks',
    'stock_movements',
    'stock_counts'
  ];
begin
  foreach t in array tables loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end loop;
end $$;
