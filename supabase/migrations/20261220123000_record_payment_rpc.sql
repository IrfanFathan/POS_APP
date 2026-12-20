-- Phase 5: Idempotent payment recording RPC for customers and ledger integrity.
-- Append-only: only INSERT into public.ledger_entries; never UPDATE/DELETE.

alter table public.ledger_entries
  add column if not exists idempotency_key uuid;

create unique index if not exists ledger_entries_store_idempotency_key_idx
  on public.ledger_entries (store_id, idempotency_key)
  where idempotency_key is not null;

create or replace function public.record_customer_payment(
  p_customer_id uuid,
  p_amount_paise integer,
  p_payment_mode text,
  p_note text default '',
  p_idempotency_key uuid default null
)
returns table (
  entry_id uuid,
  amount_paise integer,
  payment_mode text,
  note text,
  created_at timestamptz,
  customer_balance_paise bigint,
  replayed boolean
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_existing record;
  v_note text := btrim(coalesce(p_note, ''));
  v_entry_id uuid;
  v_created_at timestamptz;
  v_balance_paise bigint := 0;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required to record a payment'
      using errcode = '42501';
  end if;

  if p_customer_id is null then
    raise exception 'Customer is required'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
      from public.customers c
     where c.store_id = v_store_id
       and c.id = p_customer_id
       and c.is_active = true
  ) then
    raise exception 'Customer not found in store'
      using errcode = '23503';
  end if;

  -- Check idempotency key first for flaky-network retries
  if p_idempotency_key is not null then
    select le.id, le.amount_paise, le.payment_mode, le.note, le.created_at
      into v_existing
      from public.ledger_entries le
     where le.store_id = v_store_id
       and le.idempotency_key = p_idempotency_key
     limit 1;

    if found then
      v_balance_paise := public.get_customer_balance(p_customer_id);
      return query
      select
        v_existing.id,
        v_existing.amount_paise,
        v_existing.payment_mode,
        v_existing.note,
        v_existing.created_at,
        v_balance_paise,
        true;
      return;
    end if;
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 or p_amount_paise > 100000000 then
    raise exception 'Payment amount must be between 1 and 100000000 paise'
      using errcode = '22023';
  end if;

  if p_payment_mode is null or p_payment_mode not in ('cash', 'upi') then
    raise exception 'Payment mode must be cash or upi'
      using errcode = '22023';
  end if;

  if length(v_note) > 200 then
    raise exception 'Note must be 200 characters or fewer'
      using errcode = '22023';
  end if;

  begin
    insert into public.ledger_entries (
      store_id,
      customer_id,
      sale_id,
      staff_id,
      entry_type,
      amount_paise,
      payment_mode,
      note,
      idempotency_key
    )
    values (
      v_store_id,
      p_customer_id,
      null,
      v_staff_id,
      'payment',
      p_amount_paise,
      p_payment_mode,
      v_note,
      p_idempotency_key
    )
    returning id, public.ledger_entries.created_at
    into v_entry_id, v_created_at;
  exception when unique_violation then
    if p_idempotency_key is not null then
      select le.id, le.amount_paise, le.payment_mode, le.note, le.created_at
        into v_existing
        from public.ledger_entries le
       where le.store_id = v_store_id
         and le.idempotency_key = p_idempotency_key
       limit 1;

      if found then
        v_balance_paise := public.get_customer_balance(p_customer_id);
        return query
        select
          v_existing.id,
          v_existing.amount_paise,
          v_existing.payment_mode,
          v_existing.note,
          v_existing.created_at,
          v_balance_paise,
          true;
        return;
      end if;
    end if;
    raise;
  end;

  v_balance_paise := public.get_customer_balance(p_customer_id);

  return query
  select
    v_entry_id,
    p_amount_paise,
    p_payment_mode,
    v_note,
    v_created_at,
    v_balance_paise,
    false;
end;
$$;

revoke execute on function public.record_customer_payment(uuid, integer, text, text, uuid) from public, anon;
grant execute on function public.record_customer_payment(uuid, integer, text, text, uuid) to authenticated;

