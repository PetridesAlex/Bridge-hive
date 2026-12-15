-- Lets the sender replace their own message text. The row stays, so thread
-- order, reactions, and read cursors keep working. Writes only through this
-- SECURITY DEFINER RPC. Client update on the table stays revoked.

alter table public.organization_worker_messages
  add column if not exists edited_at timestamptz;

create or replace function public.edit_org_worker_message(
  p_message_id uuid,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_message public.organization_worker_messages;
  v_body text := trim(coalesce(p_body, ''));
  v_max_length integer := public.get_setting_int('org_worker_message_max_length', 2000);
  v_latest_id uuid;
  v_edited_at timestamptz;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if p_message_id is null then
    raise exception 'INVALID_ARGUMENTS';
  end if;

  if public.is_app_review_demo_worker(v_uid) then
    raise exception 'APP_REVIEW_DEMO_FORBIDDEN';
  end if;

  if char_length(v_body) = 0 then
    raise exception 'MESSAGE_BODY_REQUIRED';
  end if;

  if v_max_length < 1 then
    v_max_length := 2000;
  end if;

  if char_length(v_body) > v_max_length then
    raise exception 'MESSAGE_BODY_TOO_LONG';
  end if;

  select * into v_message
  from public.organization_worker_messages
  where id = p_message_id
  for update;

  if not found then
    raise exception 'MESSAGE_NOT_FOUND';
  end if;

  if not public.org_worker_is_conversation_participant(v_message.conversation_id) then
    raise exception 'MESSAGING_FORBIDDEN';
  end if;

  if v_message.sender_user_id <> v_uid then
    raise exception 'MESSAGE_EDIT_FORBIDDEN';
  end if;

  if v_message.deleted_at is not null then
    raise exception 'MESSAGE_ALREADY_DELETED';
  end if;

  if v_message.body = v_body then
    return jsonb_build_object(
      'messageId', v_message.id,
      'body', v_message.body,
      'editedAt', v_message.edited_at,
      'unchanged', true
    );
  end if;

  update public.organization_worker_messages
  set
    body = v_body,
    edited_at = now()
  where id = v_message.id
  returning edited_at into v_edited_at;

  select m.id into v_latest_id
  from public.organization_worker_messages m
  where m.conversation_id = v_message.conversation_id
    and m.deleted_at is null
  order by m.created_at desc, m.id desc
  limit 1;

  if v_latest_id = v_message.id then
    update public.organization_worker_conversations
    set
      last_message_preview = left(v_body, 280),
      updated_at = now()
    where id = v_message.conversation_id;
  end if;

  return jsonb_build_object(
    'messageId', v_message.id,
    'body', v_body,
    'editedAt', v_edited_at,
    'unchanged', false
  );
end;
$$;

revoke all on function public.edit_org_worker_message(uuid, text)
  from public, anon;
grant execute on function public.edit_org_worker_message(uuid, text)
  to authenticated;

-- Message list includes editedAt so both sides can show "Edited".
create or replace function public.list_org_worker_messages(
  p_conversation_id uuid,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_conversation public.organization_worker_conversations;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_cleared_at timestamptz;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if public.is_app_review_demo_worker(v_uid) then
    raise exception 'APP_REVIEW_DEMO_FORBIDDEN';
  end if;

  select * into v_conversation
  from public.organization_worker_conversations
  where id = p_conversation_id;

  if not found then
    raise exception 'CONVERSATION_NOT_FOUND';
  end if;

  if v_uid <> v_conversation.worker_id
     and not public.has_org_role(
       v_conversation.organization_id,
       array['org_admin'::public.org_role, 'org_scheduler'::public.org_role]
     ) then
    raise exception 'MESSAGING_FORBIDDEN';
  end if;

  select cl.cleared_at into v_cleared_at
  from public.organization_worker_conversation_clears cl
  where cl.conversation_id = p_conversation_id
    and cl.user_id = v_uid;

  return coalesce(
    (
      select jsonb_agg(to_jsonb(row_data) order by row_data."createdAt" asc, row_data.id asc)
      from (
        select *
        from (
          select
            m.id,
            m.conversation_id as "conversationId",
            m.sender_user_id as "senderUserId",
            m.sender_kind as "senderKind",
            case when m.deleted_at is null then m.body else '' end as body,
            m.client_message_id as "clientMessageId",
            m.created_at as "createdAt",
            m.deleted_at as "deletedAt",
            m.edited_at as "editedAt",
            coalesce(nullif(trim(p.full_name), ''), 'Member') as "senderName"
          from public.organization_worker_messages m
          join public.profiles p on p.id = m.sender_user_id
          where m.conversation_id = p_conversation_id
            and (v_cleared_at is null or m.created_at > v_cleared_at)
            and (
              p_before_created_at is null
              or (m.created_at, m.id) < (p_before_created_at, p_before_id)
            )
          order by m.created_at desc, m.id desc
          limit v_limit
        ) newest_first
      ) row_data
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.list_org_worker_messages(uuid, timestamptz, uuid, integer)
  from public, anon;
grant execute on function public.list_org_worker_messages(uuid, timestamptz, uuid, integer)
  to authenticated;
