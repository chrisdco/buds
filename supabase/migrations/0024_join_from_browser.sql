-- Join from a browser (docs/web-plan.md): a friend without Buds opens the
-- invite link, types a name and shares their location from the page while
-- it's open. On for new trips; the host can turn it off
-- (rooms.settings.web_join).
--
-- They're a normal traveler with a mark, via_web, not a new role: every rule
-- about travelers (limit, sending, arriving, SOS, kick) already fits, and
-- phones on an older Buds simply see another bud. What the mark changes:
-- they can't become host or convoy leader, because closing a tab would leave
-- the trip without one.

alter table public.room_members add column via_web boolean not null default false;

-- Trips made from now on. Ones already running keep it off: their hosts
-- haven't been told.
create or replace function private.web_join_on_for_new_rooms()
returns trigger
language plpgsql set search_path = public
as $$
begin
  new.settings := '{"web_join": true}'::jsonb || coalesce(new.settings, '{}'::jsonb);
  return new;
end;
$$;
create trigger rooms_web_join_default
before insert on public.rooms
for each row execute function private.web_join_on_for_new_rooms();

create or replace function public.join_room(
  p_code text,
  p_display_name text,
  p_role text default 'traveler'
) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_display_name text;
  v_room rooms;
  v_member room_members;
  v_existing boolean;
  v_travelers int;
  v_viewers int;
  -- 'web_traveler' is how a browser asks; the row is a plain traveler.
  v_web boolean := coalesce(p_role = 'web_traveler', false);
  v_role text := case when p_role = 'web_traveler' then 'traveler' else p_role end;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if v_role is null or v_role not in ('traveler','spectator','viewer') then
    return jsonb_build_object('ok', false, 'error', 'bad_role');
  end if;

  v_code := upper(trim(p_code));
  if v_code is null or v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'bad_code');
  end if;

  -- Row lock serializes concurrent joins so the capacity check below can't
  -- oversell traveler_limit.
  select * into v_room
  from rooms
  where code = v_code and status = 'active'
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'bad_code');
  end if;
  if v_room.expires_at is not null and v_room.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'room_ended');
  end if;

  select * into v_member
  from room_members
  where room_id = v_room.id and user_id = v_uid;
  -- capture now: any later SELECT INTO would clobber FOUND
  v_existing := found;

  if v_existing and v_member.kicked then
    return jsonb_build_object('ok', false, 'error', 'kicked');
  end if;

  -- already an active member: idempotent rejoin (a viewer only while web
  -- view is still on). Someone watching who now wants to share goes on below.
  if v_existing and v_member.left_at is null
     and not (v_web and v_member.role = 'viewer')
     and (v_member.role <> 'viewer'
          or coalesce((v_room.settings->>'web_view')::boolean, false)) then
    return jsonb_build_object('ok', true, 'room', to_jsonb(v_room), 'member', to_jsonb(v_member));
  end if;

  -- A lock blocks strangers, not prior members rejoining after a disconnect.
  if v_room.locked and not v_existing then
    return jsonb_build_object('ok', false, 'error', 'room_locked');
  end if;

  v_display_name := trim(p_display_name);
  if v_display_name is null or v_display_name = '' or char_length(v_display_name) > 24 then
    return jsonb_build_object('ok', false, 'error', 'bad_display_name');
  end if;

  if v_web and coalesce((v_room.settings->>'web_join')::boolean, false) is not true then
    return jsonb_build_object('ok', false, 'error', 'web_join_off');
  end if;

  -- Browser viewers only while the host has web view on, at most 10, and
  -- never as a way back in for a traveler (a viewer can't share).
  if v_role = 'viewer' then
    if coalesce((v_room.settings->>'web_view')::boolean, false) is not true then
      return jsonb_build_object('ok', false, 'error', 'web_view_off');
    end if;
    select count(*) into v_viewers
    from room_members
    where room_id = v_room.id and role = 'viewer' and left_at is null;
    if v_viewers >= 10 then
      return jsonb_build_object('ok', false, 'error', 'room_full');
    end if;
  end if;

  if v_role = 'traveler' then
    select count(*) into v_travelers
    from room_members
    where room_id = v_room.id and role = 'traveler' and left_at is null;
    if v_travelers >= v_room.traveler_limit then
      return jsonb_build_object('ok', false, 'error', 'room_full');
    end if;
  end if;

  if v_existing then
    update room_members
    set left_at = null,
        role = v_role,
        via_web = v_web,
        display_name = v_display_name,
        arrived_at = null,
        joined_at = now()
    where id = v_member.id
    returning * into v_member;
  else
    insert into room_members (room_id, user_id, display_name, role, via_web)
    values (v_room.id, v_uid, v_display_name, v_role, v_web)
    returning * into v_member;
  end if;

  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room), 'member', to_jsonb(v_member));
end;
$$;

create or replace function public.leave_room(p_room_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_leaver room_members;
  v_room rooms;
  v_successor uuid;
  v_host_active boolean;
begin
  update room_members
  set left_at = now()
  where room_id = p_room_id and user_id = v_uid and left_at is null
  returning * into v_leaver;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;

  select * into v_room from rooms where id = p_room_id;
  if found then
    select m.user_id into v_successor
    from room_members m
    where m.room_id = p_room_id and m.left_at is null and m.user_id <> v_uid
      and m.role <> 'viewer' and not m.via_web
    order by case when m.role = 'traveler' then 0 else 1 end, m.joined_at asc
    limit 1;

    if v_room.host_id = v_uid and v_successor is not null then
      update rooms
      set host_id = v_successor,
          leader_id = case when leader_id = v_uid then v_successor else leader_id end
      where id = p_room_id;
    elsif v_room.leader_id = v_uid then
      select exists (
        select 1 from room_members
        where room_id = p_room_id and user_id = v_room.host_id and left_at is null
      ) into v_host_active;
      update rooms
      set leader_id = case
        when v_host_active then v_room.host_id
        when v_successor is not null then v_successor
        else leader_id
      end
      where id = p_room_id;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.set_leader(p_room_id uuid, p_user_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not exists (
    select 1 from rooms
    where id = p_room_id and host_id = v_uid and status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'error', 'not_host');
  end if;
  if not exists (
    select 1 from room_members
    where room_id = p_room_id and user_id = p_user_id
      and role = 'traveler' and left_at is null and not via_web
  ) then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;
  update rooms
  set leader_id = p_user_id
  where id = p_room_id and host_id = v_uid and status = 'active';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_host');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Turned off: browser guests leave, and their pages say why.
create or replace function private.drop_web_travelers_when_off()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce((new.settings->>'web_join')::boolean, false) is not true then
    update room_members
    set left_at = now()
    where room_id = new.id and via_web and left_at is null;
  end if;
  return new;
end;
$$;
create trigger rooms_drop_web_travelers
after update of settings on public.rooms
for each row
when (old.settings is distinct from new.settings)
execute function private.drop_web_travelers_when_off();
