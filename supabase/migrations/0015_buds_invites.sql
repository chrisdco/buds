-- Add as bud, and invite buds straight from the list (docs/product-plan.md,
-- stage 2). No contacts and no accounts: a bud is someone you've been in a
-- room with, saved by their anonymous user id. Invites land in the app
-- (Home shows them); push can ride on this later.
--
-- Abuse limits: you can only add someone you've shared a room with, only
-- invite people you've added, at most 20 invites an hour, one live invite
-- per room per person, and an invite dies with its room (or after 12 h).
-- Tables are RPC-only (RLS on, no policies).

create table public.buds (
  owner_id uuid not null,
  bud_id uuid not null,
  name text not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, bud_id),
  check (owner_id <> bud_id)
);
alter table public.buds enable row level security;

create table public.room_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  from_id uuid not null,
  to_id uuid not null,
  from_name text not null,
  created_at timestamptz not null default now(),
  dismissed_at timestamptz,
  unique (room_id, to_id)
);
create index room_invites_to_idx on public.room_invites (to_id, created_at desc);
create index room_invites_from_idx on public.room_invites (from_id, created_at desc);
alter table public.room_invites enable row level security;

-- Save someone you've shared a room with as a bud (their latest name).
create or replace function public.add_bud(p_user_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if p_user_id is null or p_user_id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  select b.display_name into v_name
  from room_members a
  join room_members b on b.room_id = a.room_id
  where a.user_id = v_uid and b.user_id = p_user_id
    and not a.kicked and not b.kicked
  order by b.joined_at desc
  limit 1;
  if v_name is null then
    return jsonb_build_object('ok', false, 'error', 'no_shared_room');
  end if;

  insert into buds (owner_id, bud_id, name) values (v_uid, p_user_id, v_name)
  on conflict (owner_id, bud_id) do update set name = excluded.name;
  return jsonb_build_object('ok', true, 'bud', jsonb_build_object('user_id', p_user_id, 'name', v_name));
end;
$$;

create or replace function public.remove_bud(p_user_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  delete from buds where owner_id = v_uid and bud_id = p_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.list_buds()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  return jsonb_build_object('ok', true, 'buds', coalesce((
    select jsonb_agg(jsonb_build_object('user_id', bud_id, 'name', name) order by created_at desc)
    from buds where owner_id = v_uid
  ), '[]'::jsonb));
end;
$$;

-- Invite a bud into a room you're in.
create or replace function public.invite_bud(p_room_id uuid, p_user_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_from_name text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;

  select m.display_name into v_from_name
  from room_members m join rooms r on r.id = m.room_id
  where m.room_id = p_room_id and m.user_id = v_uid
    and m.left_at is null and not m.kicked and r.status = 'active';
  if v_from_name is null then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;

  if not exists (select 1 from buds where owner_id = v_uid and bud_id = p_user_id) then
    return jsonb_build_object('ok', false, 'error', 'not_bud');
  end if;

  if exists (
    select 1 from room_members
    where room_id = p_room_id and user_id = p_user_id and left_at is null and not kicked
  ) then
    return jsonb_build_object('ok', false, 'error', 'already_member');
  end if;

  if (select count(*) from room_invites where from_id = v_uid and created_at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;

  insert into room_invites (room_id, from_id, to_id, from_name)
  values (p_room_id, v_uid, p_user_id, v_from_name)
  on conflict (room_id, to_id) do update
    set from_id = excluded.from_id, from_name = excluded.from_name,
        created_at = now(), dismissed_at = null;
  return jsonb_build_object('ok', true);
end;
$$;

-- Live invites for me: room still active, not dismissed, not already in it.
create or replace function public.my_invites()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  return jsonb_build_object('ok', true, 'invites', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'from_id', i.from_id, 'from_name', i.from_name,
      'room_id', r.id, 'room_name', r.name, 'code', r.code, 'mode', r.mode,
      'created_at', i.created_at
    ) order by i.created_at desc)
    from room_invites i join rooms r on r.id = i.room_id
    where i.to_id = v_uid and i.dismissed_at is null
      and r.status = 'active' and i.created_at > now() - interval '12 hours'
      and not exists (
        select 1 from room_members m
        where m.room_id = r.id and m.user_id = v_uid and (m.left_at is null or m.kicked)
      )
  ), '[]'::jsonb));
end;
$$;

create or replace function public.dismiss_invite(p_invite_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  update room_invites set dismissed_at = now() where id = p_invite_id and to_id = v_uid;
  return jsonb_build_object('ok', true);
end;
$$;

-- Delete my data also forgets buds and invites, both ways.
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

  return jsonb_build_object('ok', true);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'add_bud(uuid)', 'remove_bud(uuid)', 'list_buds()', 'invite_bud(uuid, uuid)',
    'my_invites()', 'dismiss_invite(uuid)', 'delete_my_data()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
