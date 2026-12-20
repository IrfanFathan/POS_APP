-- Phase 3 security hardening: changing product unit alters the effective selling rate,
-- so require edit_price permission for both price_paise and unit updates.

create or replace function public.guard_product_price_permission()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.price_paise is distinct from old.price_paise
      or new.unit is distinct from old.unit)
     and auth.uid() is not null then
    if not public.has_permission('edit_price') then
      raise exception 'Permission edit_price is required to update product prices or units';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_product_price_permission() from public, anon, authenticated;

drop trigger if exists trg_products_price_permission on public.products;
create trigger trg_products_price_permission
  before update of price_paise, unit on public.products
  for each row
  execute function public.guard_product_price_permission();

