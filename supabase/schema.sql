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
create policy "Managers can manage inventory members"
  on public.inventory_members for all to authenticated
  using (public.has_inventory_permission(inventory_id, 'manage_members'))
  with check (public.has_inventory_permission(inventory_id, 'manage_members'));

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
  min_stock int not null default 5,
  bin_location text,
  image_url text,
  status text not null default 'active' check (status in ('active', 'archived')),
  notes text,
  updated_at timestamptz not null default now(),
  unique (inventory_id, sku)
);

-- สต็อกแยกตามจุดจัดเก็บจริง (Multi-Warehouse Stock Ledger)
create table if not exists public.product_warehouse_stocks (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.inventories(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  stock_qty int not null default 0,
  bin_location text,
  updated_at timestamptz not null default now(),
  unique (product_id, warehouse_id)
);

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

-- 7. Standardized Backend Search RPC (รองรับ SWR Smart Cache + Debounce Search)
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
  v_page int := greatest(1, coalesce((p_body->'pagination'->>'page')::int, 1));
  v_limit int := least(100, greatest(1, coalesce((p_body->'pagination'->>'limit')::int, 100)));
  v_offset int := (v_page - 1) * v_limit;
  v_rows jsonb := '[]'::jsonb;
  v_total int := 0;
begin
  if auth.uid() is null or not public.is_inventory_member(v_inv_id) then
    return jsonb_build_object('ok', false, 'error', jsonb_build_object('code', 'FORBIDDEN', 'message', 'Access denied'));
  end if;

  if v_scope = 'products' then
    select count(*) into v_total
    from public.products
    where inventory_id = v_inv_id
      and (v_query = '' or lower(name) like '%' || v_query || '%' or lower(sku) like '%' || v_query || '%' or lower(coalesce(barcode, '')) like '%' || v_query || '%');

    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows
    from (
      select * from public.products
      where inventory_id = v_inv_id
        and (v_query = '' or lower(name) like '%' || v_query || '%' or lower(sku) like '%' || v_query || '%' or lower(coalesce(barcode, '')) like '%' || v_query || '%')
      order by updated_at desc
      limit v_limit offset v_offset
    ) t;
  end if;

  return jsonb_build_object(
    'ok', true,
    'meta', jsonb_build_object(
      'scope', v_scope,
      'query', v_query,
      'total', v_total,
      'page', v_page,
      'limit', v_limit,
      'source', 'supabase_rpc'
    ),
    'data', v_rows
  );
end;
$$;

-- 8. เปิด Supabase Realtime Publication สำหรับทุกตารางหลัก
do $$
declare
  t text;
  tables text[] := array[
    'inventories',
    'inventory_members',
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
