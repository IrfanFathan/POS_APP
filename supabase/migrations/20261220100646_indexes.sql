-- Phase 1 Task 3: Indexes on store_id, created_at, customer_id, and all foreign keys.

-- stores
create index stores_created_at_idx on public.stores (created_at desc);

-- staff
create index staff_store_active_idx on public.staff (store_id, is_active);
create index staff_store_created_idx on public.staff (store_id, created_at desc);

-- categories
create index categories_store_sort_idx on public.categories (store_id, sort_order, created_at);

-- products
create index products_store_category_idx on public.products (store_id, category_id);
create index products_store_active_idx on public.products (store_id, is_active, created_at desc);

-- price_history
create index price_history_store_created_idx on public.price_history (store_id, created_at desc);
create index price_history_store_product_created_idx on public.price_history (store_id, product_id, created_at desc);
create index price_history_store_changed_by_idx on public.price_history (store_id, changed_by)
  where changed_by is not null;

-- customers
create index customers_store_created_idx on public.customers (store_id, created_at desc);
create unique index customers_store_phone_unique_idx on public.customers (store_id, phone)
  where phone is not null;

-- sales
create index sales_store_created_idx on public.sales (store_id, created_at desc);
create index sales_store_customer_created_idx on public.sales (store_id, customer_id, created_at desc)
  where customer_id is not null;
create index sales_store_staff_created_idx on public.sales (store_id, staff_id, created_at desc);
create index sales_store_voided_by_idx on public.sales (store_id, voided_by)
  where voided_by is not null;

-- sale_items
create index sale_items_store_sale_idx on public.sale_items (store_id, sale_id);
create index sale_items_store_product_idx on public.sale_items (store_id, product_id);
create index sale_items_store_created_idx on public.sale_items (store_id, created_at desc);

-- ledger_entries
create index ledger_entries_store_customer_created_idx
  on public.ledger_entries (store_id, customer_id, created_at desc);
create index ledger_entries_store_created_idx
  on public.ledger_entries (store_id, created_at desc);
create index ledger_entries_store_sale_idx
  on public.ledger_entries (store_id, sale_id)
  where sale_id is not null;
create index ledger_entries_store_staff_idx
  on public.ledger_entries (store_id, staff_id);
create unique index ledger_entries_one_debit_per_sale_idx
  on public.ledger_entries (store_id, sale_id)
  where entry_type = 'debit' and sale_id is not null;
create unique index ledger_entries_one_reversal_per_sale_idx
  on public.ledger_entries (store_id, sale_id)
  where entry_type = 'reversal' and sale_id is not null;

