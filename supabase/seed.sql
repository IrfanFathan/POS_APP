-- Phase 1 Task 6: Local development seed data (demo store, owner, manager, cashier, sample products, customers).
-- Uses deterministic UUIDs and dummy placeholder auth records for local testing only.

do $$
declare
  v_store_id constant uuid := '11111111-1111-4111-8111-111111111111';
  v_owner_uid constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  v_manager_uid constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  v_cashier_uid constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
  v_owner_staff_id constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  v_manager_staff_id constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  v_cashier_staff_id constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
  v_cat_broiler constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  v_cat_country constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
  v_cat_cuts constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3';
  v_cat_eggs constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc4';
begin
  -- Seed local auth.users entries for staff FKs (non-login placeholder credentials)
  insert into auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  )
  values
    (
      v_owner_uid,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'owner.demo@chickenshop.local',
      '$2a$10$demoPlaceholderHashOnlyForLocalSeed0000000000000000000',
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{}'::jsonb,
      now(),
      now()
    ),
    (
      v_manager_uid,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'manager.demo@chickenshop.local',
      '$2a$10$demoPlaceholderHashOnlyForLocalSeed0000000000000000000',
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{}'::jsonb,
      now(),
      now()
    ),
    (
      v_cashier_uid,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'cashier.demo@chickenshop.local',
      '$2a$10$demoPlaceholderHashOnlyForLocalSeed0000000000000000000',
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{}'::jsonb,
      now(),
      now()
    )
  on conflict (id) do nothing;

  insert into public.stores (id, name, address, phone, bill_header, bill_footer)
  values (
    v_store_id,
    'Malabar Poultry',
    'Kozhikode, Kerala',
    '9847000001',
    'Malabar Poultry — Fresh Chicken & Eggs',
    'Thank you! Visit again.'
  )
  on conflict (id) do nothing;

  insert into public.staff (
    id, store_id, user_id, name, phone, role,
    can_edit_price, can_void, can_discount, can_view_reports,
    can_create_order, can_mark_ready, can_edit_order_weight, can_cancel_order,
    is_active
  )
  values
    (v_owner_staff_id, v_store_id, v_owner_uid, 'Ameen', '9847000001', 'owner', true, true, true, true, true, true, true, true, true),
    (v_manager_staff_id, v_store_id, v_manager_uid, 'Rafi', '9847000002', 'manager', true, true, true, true, true, true, true, true, true),
    (v_cashier_staff_id, v_store_id, v_cashier_uid, 'Arun', '9847000003', 'cashier', false, false, false, false, true, false, true, false, true)
  on conflict (id) do nothing;

  insert into public.categories (id, store_id, name, sort_order)
  values
    (v_cat_broiler, v_store_id, 'Broiler', 1),
    (v_cat_country, v_store_id, 'Country', 2),
    (v_cat_cuts, v_store_id, 'Cuts', 3),
    (v_cat_eggs, v_store_id, 'Eggs', 4)
  on conflict (id) do nothing;

  insert into public.products (id, store_id, category_id, name, unit, price_paise, variants)
  values
    (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      v_store_id,
      v_cat_broiler,
      'Broiler Chicken (ബ്രോയിലർ ചിക്കൻ)',
      'kg',
      22000,
      '["Skinless","With Skin","Curry Cut","Biriyani Cut"]'::jsonb
    ),
    (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
      v_store_id,
      v_cat_country,
      'Country Chicken (നാടൻ കോഴി)',
      'kg',
      38000,
      '["Skinless","With Skin","Curry Cut"]'::jsonb
    ),
    (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd3',
      v_store_id,
      v_cat_cuts,
      'Chicken Legs',
      'kg',
      26000,
      '["Whole","Scored"]'::jsonb
    ),
    (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd4',
      v_store_id,
      v_cat_cuts,
      'Boneless',
      'kg',
      32000,
      '["Cubes","Strips"]'::jsonb
    ),
    (
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd5',
      v_store_id,
      v_cat_eggs,
      'Eggs (മുട്ട)',
      'piece',
      700,
      '[]'::jsonb
    )
  on conflict (id) do nothing;

  insert into public.customers (id, store_id, name, phone, notes)
  values
    ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', v_store_id, 'Rahim Hotel', '9847111001', 'Daily morning order'),
    ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', v_store_id, 'Suresh Catering', '9847111002', 'Bulk cuts'),
    ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', v_store_id, 'Fathima Mess', '9847111003', '')
  on conflict (id) do nothing;
end $$;

