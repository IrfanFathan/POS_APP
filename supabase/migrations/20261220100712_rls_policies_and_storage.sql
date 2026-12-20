-- Phase 1 Task 5: Least-privilege grants, table RLS policies, price-edit guard, and storage bucket policies.

-- Least-privilege table/view grants
revoke all on all tables in schema public from public, anon;
revoke all on all sequences in schema public from public, anon;

grant usage on schema public to authenticated, service_role;

grant select, update on public.stores to authenticated;
grant select, insert, update on public.staff to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update on public.products to authenticated;
grant select on public.price_history to authenticated;
grant select, insert, update on public.customers to authenticated;
grant select, insert, update on public.sales to authenticated;
grant select, insert on public.sale_items to authenticated;
grant select, insert on public.ledger_entries to authenticated;
grant select on public.customer_balances to authenticated;
grant execute on function public.get_customer_balance(uuid) to authenticated, service_role;
revoke execute on function public.get_customer_balance(uuid) from public, anon;

-- Guard triggers for column-level integrity
create or replace function public.guard_staff_updates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.store_id is distinct from old.store_id or new.user_id is distinct from old.user_id then
    raise exception 'staff store_id and user_id cannot be reassigned';
  end if;

  if old.role = 'owner'
     and old.is_active = true
     and (new.role <> 'owner' or new.is_active = false) then
    if not exists (
      select 1
        from public.staff s
       where s.store_id = old.store_id
         and s.id <> old.id
         and s.role = 'owner'
         and s.is_active = true
    ) then
      raise exception 'Cannot deactivate or demote the last active store owner';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.guard_staff_updates() from public, anon, authenticated;

create trigger trg_staff_guard_updates
  before update on public.staff
  for each row
  execute function public.guard_staff_updates();

create or replace function public.guard_product_price_permission()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.price_paise is distinct from old.price_paise and auth.uid() is not null then
    if not public.has_permission('edit_price') then
      raise exception 'Permission edit_price is required to update product prices';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_product_price_permission() from public, anon, authenticated;

create trigger trg_products_price_permission
  before update of price_paise on public.products
  for each row
  execute function public.guard_product_price_permission();

-- stores policies
create policy stores_select_own
  on public.stores
  for select
  to authenticated
  using (id = (select public.current_store_id()));

create policy stores_update_owner
  on public.stores
  for update
  to authenticated
  using (
    id = (select public.current_store_id())
    and (select public.current_staff_role()) = 'owner'
  )
  with check (
    id = (select public.current_store_id())
    and (select public.current_staff_role()) = 'owner'
  );

-- staff policies
create policy staff_select_store
  on public.staff
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy staff_insert_owner
  on public.staff
  for insert
  to authenticated
  with check (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) = 'owner'
  );

create policy staff_update_owner
  on public.staff
  for update
  to authenticated
  using (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) = 'owner'
  )
  with check (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) = 'owner'
  );

-- categories policies
create policy categories_select_store
  on public.categories
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy categories_insert_manager
  on public.categories
  for insert
  to authenticated
  with check (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) in ('owner', 'manager')
  );

create policy categories_update_manager
  on public.categories
  for update
  to authenticated
  using (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) in ('owner', 'manager')
  )
  with check (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) in ('owner', 'manager')
  );

create policy categories_delete_manager
  on public.categories
  for delete
  to authenticated
  using (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) in ('owner', 'manager')
  );

-- products policies
create policy products_select_store
  on public.products
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy products_insert_manager
  on public.products
  for insert
  to authenticated
  with check (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) in ('owner', 'manager')
    and (select public.has_permission('edit_price'))
  );

create policy products_update_manager
  on public.products
  for update
  to authenticated
  using (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) in ('owner', 'manager')
  )
  with check (
    store_id = (select public.current_store_id())
    and (select public.current_staff_role()) in ('owner', 'manager')
  );

-- price_history policies (read-only for store staff; writes are trigger-only)
create policy price_history_select_store
  on public.price_history
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

-- customers policies
create policy customers_select_store
  on public.customers
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy customers_insert_store
  on public.customers
  for insert
  to authenticated
  with check (store_id = (select public.current_store_id()));

create policy customers_update_store
  on public.customers
  for update
  to authenticated
  using (store_id = (select public.current_store_id()))
  with check (store_id = (select public.current_store_id()));

-- sales policies (insert by active staff; update only for void by authorized role)
create policy sales_select_store
  on public.sales
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy sales_insert_store
  on public.sales
  for insert
  to authenticated
  with check (
    store_id = (select public.current_store_id())
    and staff_id = (select public.current_staff_id())
    and voided_at is null
    and voided_by is null
    and void_reason is null
    and (discount_paise = 0 or (select public.has_permission('discount')))
  );

create policy sales_update_void
  on public.sales
  for update
  to authenticated
  using (
    store_id = (select public.current_store_id())
    and voided_at is null
    and (select public.has_permission('void'))
  )
  with check (
    store_id = (select public.current_store_id())
    and voided_at is not null
    and voided_by = (select public.current_staff_id())
    and (select public.has_permission('void'))
  );

-- sale_items policies (append-only)
create policy sale_items_select_store
  on public.sale_items
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy sale_items_insert_store
  on public.sale_items
  for insert
  to authenticated
  with check (
    store_id = (select public.current_store_id())
    and exists (
      select 1
        from public.sales s
       where s.id = public.sale_items.sale_id
         and s.store_id = (select public.current_store_id())
         and s.staff_id = (select public.current_staff_id())
         and s.voided_at is null
    )
  );

-- ledger_entries policies (append-only; debits require active sale, reversals require void permission + existing debit)
create policy ledger_entries_select_store
  on public.ledger_entries
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy ledger_entries_insert_store
  on public.ledger_entries
  for insert
  to authenticated
  with check (
    store_id = (select public.current_store_id())
    and staff_id = (select public.current_staff_id())
    and (
      (
        entry_type = 'debit'
        and public.ledger_entries.sale_id is not null
        and exists (
          select 1
            from public.sales s
           where s.id = public.ledger_entries.sale_id
             and s.store_id = (select public.current_store_id())
             and s.customer_id = public.ledger_entries.customer_id
             and s.voided_at is null
             and s.due_paise = public.ledger_entries.amount_paise
        )
      )
      or entry_type = 'payment'
      or (
        entry_type = 'reversal'
        and (select public.has_permission('void'))
        and exists (
          select 1
            from public.sales s
           where s.id = public.ledger_entries.sale_id
             and s.store_id = (select public.current_store_id())
             and s.customer_id = public.ledger_entries.customer_id
             and s.voided_at is not null
             and s.due_paise = public.ledger_entries.amount_paise
        )
      )
    )
  );

-- Private storage bucket for product images (WebP, store-scoped path: <store_id>/<filename>)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  false,
  524288,
  array['image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy product_images_select_store
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select public.current_store_id()::text)
  );

create policy product_images_insert_manager
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and name !~ '\.\.'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select public.current_store_id()::text)
    and (select public.current_staff_role()) in ('owner', 'manager')
  );

create policy product_images_update_manager
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select public.current_store_id()::text)
    and (select public.current_staff_role()) in ('owner', 'manager')
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select public.current_store_id()::text)
    and (select public.current_staff_role()) in ('owner', 'manager')
  );

create policy product_images_delete_manager
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select public.current_store_id()::text)
    and (select public.current_staff_role()) in ('owner', 'manager')
  );
