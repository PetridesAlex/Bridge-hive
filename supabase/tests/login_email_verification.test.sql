-- login_email_verification.test.sql
-- Password-only sessions lose organization and platform-admin grants until
-- the sign-in is confirmed by email (amr otp/magiclink, or invite/recovery).

begin;

select plan(14);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '00000000-0000-0000-0000-000000000000',
    'e1000001-0000-4000-8000-000000000001',
    'authenticated', 'authenticated', 'login-verify-admin@test.local', 'x',
    now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Login Verify Admin"}'::jsonb, now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'e1000001-0000-4000-8000-000000000002',
    'authenticated', 'authenticated', 'login-verify-org@test.local', 'x',
    now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Login Verify Org Admin"}'::jsonb, now(), now()
  )
on conflict (id) do nothing;

insert into public.profiles (id, full_name) values
  ('e1000001-0000-4000-8000-000000000001', 'Login Verify Admin'),
  ('e1000001-0000-4000-8000-000000000002', 'Login Verify Org Admin')
on conflict (id) do nothing;

insert into public.platform_admin_roles (user_id, role) values
  ('e1000001-0000-4000-8000-000000000001', 'platform_super_admin')
on conflict (user_id) do nothing;

insert into public.organizations (id, legal_name, display_name, slug, status) values
  (
    'e2000001-0000-4000-8000-000000000001',
    'Login Verify Hospital Ltd', 'Login Verify Hospital',
    'login-verify-hospital', 'active'
  )
on conflict (id) do nothing;

insert into public.organization_members (organization_id, user_id, role, status) values
  (
    'e2000001-0000-4000-8000-000000000001',
    'e1000001-0000-4000-8000-000000000002',
    'org_admin', 'active'
  )
on conflict (organization_id, user_id) do nothing;

create or replace function pg_temp.auth_with_amr(p_uid uuid, p_methods text[])
returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', p_uid::text,
      'role', 'authenticated',
      'aud', 'authenticated',
      'amr', (
        select json_agg(json_build_object('method', m, 'timestamp', 0))
        from unnest(p_methods) as m
      )
    )::text,
    true
  );
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
end;
$$;

create or replace function pg_temp.clear_auth()
returns void
language plpgsql
as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
end;
$$;

-- Password-only sessions --------------------------------------------------

select pg_temp.auth_with_amr('e1000001-0000-4000-8000-000000000001', array['password']);
select is(public.is_platform_admin(), false, 'password-only admin session is not a platform admin');
select is(
  public.is_platform_admin('platform_super_admin'), false,
  'password-only super admin session has no super admin grant'
);
select pg_temp.clear_auth();

select pg_temp.auth_with_amr('e1000001-0000-4000-8000-000000000002', array['password']);
select is(
  public.is_org_member('e2000001-0000-4000-8000-000000000001'), false,
  'password-only org session is not an org member'
);
select is(
  public.has_org_role('e2000001-0000-4000-8000-000000000001', array['org_admin']::public.org_role[]),
  false,
  'password-only org session has no org role'
);
select is(
  (select count(*)::int from public.organizations where id = 'e2000001-0000-4000-8000-000000000001'),
  0,
  'password-only org session cannot read its organization'
);
select pg_temp.clear_auth();

-- Email-confirmed sessions ------------------------------------------------

select pg_temp.auth_with_amr('e1000001-0000-4000-8000-000000000001', array['otp']);
select is(public.is_platform_admin(), true, 'otp-confirmed admin session is a platform admin');
select pg_temp.clear_auth();

select pg_temp.auth_with_amr('e1000001-0000-4000-8000-000000000001', array['password', 'magiclink']);
select is(public.is_platform_admin(), true, 'magiclink-confirmed admin session is a platform admin');
select pg_temp.clear_auth();

select pg_temp.auth_with_amr('e1000001-0000-4000-8000-000000000002', array['otp']);
select is(
  public.is_org_member('e2000001-0000-4000-8000-000000000001'), true,
  'otp-confirmed org session is an org member'
);
select is(
  public.has_org_role('e2000001-0000-4000-8000-000000000001', array['org_admin']::public.org_role[]),
  true,
  'otp-confirmed org session keeps its org role'
);
select is(
  (select count(*)::int from public.organizations where id = 'e2000001-0000-4000-8000-000000000001'),
  1,
  'otp-confirmed org session can read its organization'
);
select pg_temp.clear_auth();

select pg_temp.auth_with_amr('e1000001-0000-4000-8000-000000000002', array['recovery']);
select is(
  public.is_org_member('e2000001-0000-4000-8000-000000000001'), true,
  'recovery activation session is an org member'
);
select pg_temp.clear_auth();

select pg_temp.auth_with_amr('e1000001-0000-4000-8000-000000000002', array['invite']);
select is(
  public.is_org_member('e2000001-0000-4000-8000-000000000001'), true,
  'invite activation session is an org member'
);
select pg_temp.clear_auth();

select pg_temp.auth_with_amr('e1000001-0000-4000-8000-000000000002', array['oauth']);
select is(
  public.is_org_member('e2000001-0000-4000-8000-000000000001'), false,
  'oauth-only session is not an org member'
);
select pg_temp.clear_auth();

-- Claims without amr (service role, fixtures) keep existing behaviour.
select pg_temp.auth_with_amr('e1000001-0000-4000-8000-000000000001', array[]::text[]);
select is(public.is_platform_admin(), true, 'claims without amr keep platform admin grant');
select pg_temp.clear_auth();

select * from finish();
rollback;
