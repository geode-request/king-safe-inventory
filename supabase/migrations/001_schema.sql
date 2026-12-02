-- =====================================================================
-- KING SAFE Inventory Management — schema, security, and functions
-- Run in the Supabase SQL editor (or `supabase db push`).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null check (length(trim(full_name)) between 1 and 120),
  email       text not null unique,
  role        text not null default 'staff'
              check (role in ('super_admin', 'administrator', 'staff')),
  is_active   boolean not null default true,   -- needed for disable / reactivate
  created_at  timestamptz not null default now()
);

-- Only ONE super admin may ever exist.
create unique index if not exists profiles_single_super_admin
  on public.profiles ((role)) where role = 'super_admin';

create or replace function public.profiles_guard() returns trigger
language plpgsql as $$
begin
  new.email := lower(trim(new.email));

  -- Super Admin is reserved for one specific email address.
  if new.role = 'super_admin' and new.email <> 'lukelabrador05@gmail.com' then
    raise exception 'Super Admin is reserved for lukelabrador05@gmail.com';
  end if;

  if tg_op = 'UPDATE' and old.role = 'super_admin' then
    if new.role <> 'super_admin' then
      raise exception 'The Super Admin role cannot be removed';
    end if;
    if new.is_active = false then
      raise exception 'The Super Admin account cannot be disabled';
    end if;
  end if;
  return new;
end $$;

create or replace function public.profiles_no_delete_super() returns trigger
language plpgsql as $$
begin
  if old.role = 'super_admin' then
    raise exception 'The Super Admin account cannot be deleted';
  end if;
  return old;
end $$;

drop trigger if exists trg_profiles_guard on public.profiles;
create trigger trg_profiles_guard before insert or update on public.profiles
  for each row execute function public.profiles_guard();

drop trigger if exists trg_profiles_no_delete_super on public.profiles;
create trigger trg_profiles_no_delete_super before delete on public.profiles
  for each row execute function public.profiles_no_delete_super();

-- ---------------------------------------------------------------------
-- products  (exactly the approved inventory fields + internal id)
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id             uuid primary key default gen_random_uuid(),
  product_name   text not null check (length(trim(product_name)) between 1 and 200),
  quantity       integer not null default 0 check (quantity >= 0),
  unit           text not null default 'pcs' check (length(trim(unit)) between 1 and 40),
  cost_price     numeric(14,2) not null default 0 check (cost_price >= 0),
  selling_price  numeric(14,2) not null default 0 check (selling_price >= 0),
  minimum_stock  integer not null default 0 check (minimum_stock >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create unique index if not exists products_name_unique
  on public.products (lower(trim(product_name)));
create index if not exists products_quantity_idx on public.products (quantity);

create or replace function public.products_before_write() returns trigger
language plpgsql as $$
begin
  new.product_name := trim(new.product_name);
  new.unit := trim(new.unit);
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;

drop trigger if exists trg_products_before_write on public.products;
create trigger trg_products_before_write before insert or update on public.products
  for each row execute function public.products_before_write();

-- ---------------------------------------------------------------------
-- stock_transactions  (survives product deletion via name snapshot)
-- ---------------------------------------------------------------------
create table if not exists public.stock_transactions (
  id                uuid primary key default gen_random_uuid(),
  product_id        uuid references public.products(id) on delete set null,
  product_name      text not null,                       -- historical snapshot
  transaction_type  text not null check (transaction_type in ('stock_in', 'stock_out', 'adjustment')),
  previous_quantity integer not null check (previous_quantity >= 0),
  quantity_changed  integer not null,                    -- signed: + in, - out
  new_quantity      integer not null check (new_quantity >= 0),
  reference_number  text,
  reason            text,
  notes             text,
  transaction_date  date not null default current_date,
  performed_by      uuid references public.profiles(id) on delete set null,
  performed_by_name text,                                -- historical snapshot
  idempotency_key   uuid unique,                         -- blocks duplicate submissions
  created_at        timestamptz not null default now()
);
create index if not exists stock_tx_product_idx on public.stock_transactions (product_id);
create index if not exists stock_tx_created_idx on public.stock_transactions (created_at desc);
create index if not exists stock_tx_type_idx on public.stock_transactions (transaction_type);

-- ---------------------------------------------------------------------
-- activity_logs  (append-only)
-- ---------------------------------------------------------------------
create table if not exists public.activity_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles(id) on delete set null,
  user_name   text,
  action      text not null,
  description text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists activity_logs_created_idx on public.activity_logs (created_at desc);
create index if not exists activity_logs_user_idx on public.activity_logs (user_id);

-- ---------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------
create or replace function public.auth_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create or replace function public.write_log(p_user uuid, p_action text, p_desc text) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  select full_name into v_name from public.profiles where id = p_user;
  insert into public.activity_logs (user_id, user_name, action, description)
  values (p_user, v_name, p_action, p_desc);
end $$;

-- Client-callable logger with a strict whitelist of actions.
create or replace function public.log_activity(p_action text, p_description text default '') returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() is null then raise exception 'Not authorised'; end if;
  if p_action not in ('login', 'logout', 'password_changed', 'settings_changed') then
    raise exception 'Action not allowed';
  end if;
  perform public.write_log(auth.uid(), p_action, left(coalesce(p_description, ''), 500));
end $$;

-- ---------------------------------------------------------------------
-- Audit trigger for products (create / edit / delete / direct qty edits)
-- ---------------------------------------------------------------------
create or replace function public.products_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid   uuid := auth.uid();
  uname text;
  skip  boolean := coalesce(current_setting('app.skip_adjust_log', true), '') = '1';
  d     text := '';
begin
  select full_name into uname from public.profiles where id = uid;

  if tg_op = 'INSERT' then
    perform public.write_log(uid, 'product_created',
      format('Created product "%s" (qty %s %s)', new.product_name, new.quantity, new.unit));
    if new.quantity > 0 and not skip then
      insert into public.stock_transactions
        (product_id, product_name, transaction_type, previous_quantity, quantity_changed,
         new_quantity, reason, notes, performed_by, performed_by_name)
      values (new.id, new.product_name, 'adjustment', 0, new.quantity, new.quantity,
              'Initial stock', 'Product created', uid, uname);
    end if;
    return new;

  elsif tg_op = 'UPDATE' then
    if new.product_name is distinct from old.product_name then
      d := d || format('name "%s" -> "%s"; ', old.product_name, new.product_name); end if;
    if new.unit is distinct from old.unit then
      d := d || format('unit %s -> %s; ', old.unit, new.unit); end if;
    if new.cost_price is distinct from old.cost_price then
      d := d || format('cost %s -> %s; ', old.cost_price, new.cost_price); end if;
    if new.selling_price is distinct from old.selling_price then
      d := d || format('selling %s -> %s; ', old.selling_price, new.selling_price); end if;
    if new.minimum_stock is distinct from old.minimum_stock then
      d := d || format('min stock %s -> %s; ', old.minimum_stock, new.minimum_stock); end if;
    if new.quantity is distinct from old.quantity and not skip then
      d := d || format('quantity %s -> %s; ', old.quantity, new.quantity);
      insert into public.stock_transactions
        (product_id, product_name, transaction_type, previous_quantity, quantity_changed,
         new_quantity, reason, notes, performed_by, performed_by_name)
      values (new.id, new.product_name, 'adjustment', old.quantity, new.quantity - old.quantity,
              new.quantity, 'Manual adjustment', 'Edited in Inventory Register', uid, uname);
    end if;
    if d <> '' then
      perform public.write_log(uid, 'product_updated', format('Updated "%s": %s', new.product_name, d));
    end if;
    return new;

  else
    perform public.write_log(uid, 'product_deleted',
      format('Deleted product "%s" (qty %s %s)', old.product_name, old.quantity, old.unit));
    return old;
  end if;
end $$;

drop trigger if exists trg_products_audit on public.products;
create trigger trg_products_audit after insert or update or delete on public.products
  for each row execute function public.products_audit();

-- ---------------------------------------------------------------------
-- Atomic stock transactions (Stock In / Stock Out)
-- ---------------------------------------------------------------------
create or replace function public.record_stock_transaction(
  p_product_id      uuid,
  p_type            text,
  p_quantity        integer,
  p_reference       text default null,
  p_reason          text default null,
  p_notes           text default null,
  p_date            date default current_date,
  p_idempotency_key uuid default null
) returns public.stock_transactions
language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_name text;
  v_prod public.products%rowtype;
  v_new  integer;
  v_tx   public.stock_transactions%rowtype;
begin
  select full_name into v_name from public.profiles where id = v_uid and is_active;
  if v_name is null then raise exception 'Not authorised'; end if;

  if p_type not in ('stock_in', 'stock_out') then raise exception 'Invalid transaction type'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Quantity must be greater than zero'; end if;
  if p_type = 'stock_out' and coalesce(trim(p_reason), '') = '' then
    raise exception 'A reason is required for Stock Out';
  end if;

  -- Row lock serialises concurrent transactions on the same product.
  select * into v_prod from public.products where id = p_product_id for update;
  if not found then raise exception 'Product not found'; end if;

  -- Duplicate-submission guard (checked after the lock, so it is race-free).
  if p_idempotency_key is not null then
    select * into v_tx from public.stock_transactions where idempotency_key = p_idempotency_key;
    if found then return v_tx; end if;
  end if;

  if p_type = 'stock_in' then
    v_new := v_prod.quantity + p_quantity;
  else
    if v_prod.quantity < p_quantity then
      raise exception 'Insufficient stock: only % % available', v_prod.quantity, v_prod.unit;
    end if;
    v_new := v_prod.quantity - p_quantity;
  end if;

  perform set_config('app.skip_adjust_log', '1', true);
  update public.products set quantity = v_new where id = p_product_id;
  perform set_config('app.skip_adjust_log', '', true);

  insert into public.stock_transactions
    (product_id, product_name, transaction_type, previous_quantity, quantity_changed, new_quantity,
     reference_number, reason, notes, transaction_date, performed_by, performed_by_name, idempotency_key)
  values
    (v_prod.id, v_prod.product_name, p_type, v_prod.quantity,
     case when p_type = 'stock_in' then p_quantity else -p_quantity end, v_new,
     nullif(trim(p_reference), ''), nullif(trim(p_reason), ''), nullif(trim(p_notes), ''),
     coalesce(p_date, current_date), v_uid, v_name, p_idempotency_key)
  returning * into v_tx;

  perform public.write_log(v_uid, p_type,
    format('%s %s %s of "%s" (%s -> %s)',
      case when p_type = 'stock_in' then 'Stock In:' else 'Stock Out:' end,
      p_quantity, v_prod.unit, v_prod.product_name, v_prod.quantity, v_new));

  return v_tx;
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles           enable row level security;
alter table public.products           enable row level security;
alter table public.stock_transactions enable row level security;
alter table public.activity_logs      enable row level security;

-- profiles: any active user can read (names are shown in history); only Super Admin edits.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (public.auth_role() is not null);
drop policy if exists profiles_update_super on public.profiles;
create policy profiles_update_super on public.profiles for update to authenticated
  using (public.auth_role() = 'super_admin') with check (public.auth_role() = 'super_admin');
-- No insert/delete policies: accounts are created/deleted only by the Edge Function (service role).

-- products: everyone active reads; Super Admin + Administrator write.
drop policy if exists products_select on public.products;
create policy products_select on public.products for select to authenticated
  using (public.auth_role() is not null);
drop policy if exists products_insert on public.products;
create policy products_insert on public.products for insert to authenticated
  with check (public.auth_role() in ('super_admin', 'administrator'));
drop policy if exists products_update on public.products;
create policy products_update on public.products for update to authenticated
  using (public.auth_role() in ('super_admin', 'administrator'))
  with check (public.auth_role() in ('super_admin', 'administrator'));
drop policy if exists products_delete on public.products;
create policy products_delete on public.products for delete to authenticated
  using (public.auth_role() in ('super_admin', 'administrator'));

-- stock_transactions + activity_logs: read-only for clients; writes only via SECURITY DEFINER functions.
drop policy if exists tx_select on public.stock_transactions;
create policy tx_select on public.stock_transactions for select to authenticated
  using (public.auth_role() is not null);
drop policy if exists logs_select on public.activity_logs;
create policy logs_select on public.activity_logs for select to authenticated
  using (public.auth_role() is not null);

-- ---------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate on public.stock_transactions from authenticated;
revoke insert, update, delete, truncate on public.activity_logs from authenticated;
revoke insert, delete, truncate on public.profiles from authenticated;
revoke update on public.profiles from authenticated;
grant update (full_name, role, is_active) on public.profiles to authenticated; -- RLS limits to Super Admin

revoke all on function public.write_log(uuid, text, text) from public, anon, authenticated;
revoke all on function public.log_activity(text, text) from public, anon;
revoke all on function public.record_stock_transaction(uuid, text, integer, text, text, text, date, uuid) from public, anon;
revoke all on function public.auth_role() from public, anon;
grant execute on function public.log_activity(text, text) to authenticated;
grant execute on function public.record_stock_transaction(uuid, text, integer, text, text, text, date, uuid) to authenticated;
grant execute on function public.auth_role() to authenticated;
