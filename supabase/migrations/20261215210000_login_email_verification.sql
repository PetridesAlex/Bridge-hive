-- Organization and platform-admin access requires an email-confirmed session.
--
-- The web dashboards sign in with a password, then email a single-use Supabase
-- token. Only the session created from that token (amr method otp/magiclink),
-- or from invite/recovery activation links, carries organization or admin
-- rights. A password-only session keeps its identity but loses every
-- is_org_member / has_org_role / is_platform_admin grant, so RLS and admin RPCs
-- reject it even when called directly through the API.

create or replace function public.is_login_email_verified()
returns boolean
language sql
stable
set search_path = public
as $$
  select case
    -- Tokens without an amr array are not minted by Supabase Auth for end
    -- users (service role, SQL test fixtures); they are not password sessions.
    when jsonb_typeof(auth.jwt() -> 'amr') is distinct from 'array' then true
    else exists (
      select 1
      from jsonb_array_elements(auth.jwt() -> 'amr') as a(entry)
      where a.entry ->> 'method' in ('otp', 'magiclink', 'recovery', 'invite')
    )
  end;
$$;

revoke all on function public.is_login_email_verified() from public;
grant execute on function public.is_login_email_verified() to authenticated, service_role;

create or replace function public.is_platform_admin(
  p_required_role public.platform_admin_role default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_login_email_verified()
    and exists (
      select 1
      from public.platform_admin_roles r
      join public.profiles p on p.id = r.user_id
      where r.user_id = auth.uid()
        and p.account_status = 'active'
        and (
          p_required_role is null
          or r.role = p_required_role
          or r.role = 'platform_super_admin'
        )
    );
$$;

create or replace function public.is_org_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_login_email_verified()
    and exists (
      select 1
      from public.organization_members m
      where m.organization_id = p_organization_id
        and m.user_id = auth.uid()
        and m.status = 'active'
    );
$$;

create or replace function public.has_org_role(
  p_organization_id uuid,
  p_roles public.org_role[]
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_login_email_verified()
    and exists (
      select 1
      from public.organization_members m
      where m.organization_id = p_organization_id
        and m.user_id = auth.uid()
        and m.status = 'active'
        and m.role = any (p_roles)
    );
$$;
