begin;
select plan(4);

do $$
declare
  v_uid uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8';
begin
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  values (
    v_uid,
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated',
    'invitee@chickenshop.local',
    '$2a$10$demoPlaceholderHashOnlyForLocalSeed0000000000000000000',
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  );
end $$;

-- 1. authenticated role cannot execute admin_create_staff_with_pin
set local role authenticated;
select throws_ok(
  $$select public.admin_create_staff_with_pin(
    '11111111-1111-4111-8111-111111111111'::uuid,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8'::uuid,
    'Blocked User',
    '9847099988',
    'cashier',
    'scrypt$salt$hash',
    false, false, false, false
  )$$,
  '42501',
  null,
  'authenticated role cannot invoke admin_create_staff_with_pin'
);

-- 2. service_role cannot invite an owner
reset role;
select throws_ok(
  $$select public.admin_create_staff_with_pin(
    '11111111-1111-4111-8111-111111111111'::uuid,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8'::uuid,
    'Illegal Owner',
    '9847099988',
    'owner',
    'scrypt$salt$hash',
    true, true, true, true
  )$$,
  '22023',
  null,
  'admin_create_staff_with_pin rejects owner role'
);

-- 3. Valid cashier invite coerces restricted flags to false and inserts private.staff_pins
select results_eq(
  $$select r.role, r.can_edit_price, r.can_void, r.can_discount, r.can_view_reports
    from public.admin_create_staff_with_pin(
      '11111111-1111-4111-8111-111111111111'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa8'::uuid,
      'New Cashier',
      '9847099988',
      'cashier',
      'scrypt$salt$hash',
      true, true, true, true
    ) as r$$,
  $$values ('cashier'::text, false, false, true, false)$$,
  'cashier invite enforces restricted flags and creates staff row'
);

-- 4. Pin row exists in private.staff_pins
select results_eq(
  $$select p.pin_hash
    from private.staff_pins p
    join public.staff s on s.id = p.staff_id
    where s.phone = '9847099988'$$,
  $$values ('scrypt$salt$hash'::text)$$,
  'private.staff_pins stores pin hash atomically with staff invite'
);

select * from finish();
rollback;

