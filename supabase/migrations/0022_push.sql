-- Push notifications, for the two things that can't wait until Buds is open:
-- a bud invited you, and someone in your trip raised an SOS. Everything else
-- stays on the phone (services/announce.ts).
--
-- Flow: a trigger writes one row to push_outbox and pokes the `push` edge
-- function with its id. The function takes the row (deleting it), looks up
-- the phones and sends. The id is a random uuid that works once, so the
-- function needs no shared secret: a caller who doesn't know a live id can
-- do nothing. Nothing about location is in a push.
--
-- Off until app_config has the function's address, set by hand per project
-- so a local stack never calls the hosted one:
--   insert into app_config (key, value) values
--     ('push', '{"url": "https://<ref>.supabase.co/functions/v1/push"}');

create extension if not exists pg_net with schema extensions;

-- One row per phone. The token is the phone's address at Expo's push
-- service; a phone that starts over (new anonymous id) moves with its token.
create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,80}\]$'),
  user_id uuid not null,
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

create table public.push_outbox (
  id uuid primary key default gen_random_uuid(),
  to_ids uuid[] not null,
  message jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from anon, authenticated;

-- When each kind last went out, so nobody can make a phone buzz on repeat.
create table private.push_sent (
  key text primary key,
  at timestamptz not null default now()
);

create or replace function public.save_push_token(p_token text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,80}\]$' then
    return jsonb_build_object('ok', false, 'error', 'bad_token');
  end if;
  insert into push_tokens (token, user_id) values (p_token, v_uid)
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
  -- One person has one phone, sometimes two. Keep the newest three.
  delete from push_tokens
  where user_id = v_uid and token not in (
    select token from push_tokens where user_id = v_uid order by updated_at desc limit 3
  );
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.save_push_token(text) from public, anon;
grant execute on function public.save_push_token(text) to authenticated;

-- Queue one push, at most once per p_every for the same p_key.
create or replace function private.queue_push(p_key text, p_every interval, p_to uuid[], p_message jsonb)
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_url text;
  v_id uuid;
begin
  select value->>'url' into v_url from app_config where key = 'push';
  if v_url is null or not exists (select 1 from push_tokens where user_id = any (p_to)) then
    return;
  end if;

  insert into private.push_sent as s (key) values (p_key)
  on conflict (key) do update set at = now() where s.at < now() - p_every;
  if not found then
    return;
  end if;

  insert into push_outbox (to_ids, message) values (p_to, p_message) returning id into v_id;
  -- Sent after commit, in the background: never slows the caller down.
  perform net.http_post(url := v_url, body := jsonb_build_object('id', v_id));
end;
$$;
revoke all on function private.queue_push(text, interval, uuid[], jsonb) from public, anon, authenticated;

create or replace function public.push_room_invite()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_room rooms;
begin
  select * into v_room from rooms where id = new.room_id;
  perform private.queue_push(
    'invite:' || new.room_id || ':' || new.to_id, interval '10 minutes',
    array[new.to_id],
    jsonb_build_object(
      'kind', 'invite',
      'tag', 'invite-' || new.room_id,
      'title', split_part(new.from_name, ' ', 1) || ' invited you',
      'body', v_room.name || '. Tap to join on Buds.',
      'code', v_room.code
    )
  );
  return null;
exception when others then
  -- The invite itself must never fail because of its push.
  raise warning 'push_room_invite: %', sqlerrm;
  return null;
end;
$$;

create trigger room_invites_push
after insert or update of created_at on public.room_invites
for each row execute function public.push_room_invite();

create or replace function public.push_sos()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform private.queue_push(
    'sos:' || new.room_id || ':' || new.user_id, interval '1 minute',
    array(
      select user_id from room_members
      where room_id = new.room_id and user_id <> new.user_id
        and left_at is null and not kicked and role <> 'viewer'
    ),
    jsonb_build_object(
      'kind', 'sos',
      -- Same id the app gives its own alert (roomDispatch.ts), so a phone
      -- that gets both shows one.
      'tag', 'sos-' || new.user_id || '-' || floor(extract(epoch from new.sos_at) * 1000)::bigint,
      'title', 'SOS — ' || new.display_name || ' needs help',
      'body', 'Tap to open Buds and see their live location.',
      'room', new.room_id
    )
  );
  return null;
exception when others then
  raise warning 'push_sos: %', sqlerrm;
  return null;
end;
$$;

create trigger room_members_push_sos
after update of sos_at on public.room_members
for each row
when (new.sos_at is not null and new.sos_at is distinct from old.sos_at)
execute function public.push_sos();

revoke all on function public.push_room_invite() from public, anon, authenticated;
revoke all on function public.push_sos() from public, anon, authenticated;

-- What the function didn't pick up is stale; the repeat guard needs an hour.
select cron.schedule(
  'buds-push-cleanup',
  '17 * * * *',
  $$
    delete from public.push_outbox where created_at < now() - interval '1 hour';
    delete from private.push_sent where at < now() - interval '1 hour';
  $$
);

-- Delete my data also forgets the phone.
create or replace function public.delete_my_data()
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_signed_in');
  end if;

  for v_room in
    select room_id from room_members where user_id = v_uid and left_at is null
  loop
    perform public.leave_room(v_room);
  end loop;

  delete from room_members where user_id = v_uid;

  delete from rooms r
  where r.host_id = v_uid
    and not exists (select 1 from room_members m where m.room_id = r.id);

  delete from buds where owner_id = v_uid or bud_id = v_uid;
  delete from room_invites where from_id = v_uid or to_id = v_uid;
  delete from push_tokens where user_id = v_uid;

  return jsonb_build_object('ok', true);
end;
$$;
