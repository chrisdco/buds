-- Web viewer (docs/next-features.md §3): someone without the app watches a
-- room in a browser at buds-join.vercel.app/watch/CODE. A viewer is a room
-- member who only watches: anonymous sign-in, join_room(code, name,
-- 'viewer'), the same private channel. Off by default; the host turns it on
-- per room (rooms.settings.web_view). Viewers never count toward the
-- traveler limit (max 10), can't send on the channel, never become host or
-- leader, and are dropped when web view goes off.

alter table public.room_members drop constraint room_members_role_check;
alter table public.room_members add constraint room_members_role_check
  check (role in ('traveler','spectator','viewer'));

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
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if p_role not in ('traveler','spectator','viewer') then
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
  -- view is still on)
  if v_existing and v_member.left_at is null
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

  -- Browser viewers only while the host has web view on, at most 10, and
  -- never as a way back in for a traveler (a viewer can't share).
  if p_role = 'viewer' then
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

  if p_role = 'traveler' then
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
        role = p_role,
        display_name = v_display_name,
        arrived_at = null,
        joined_at = now()
    where id = v_member.id
    returning * into v_member;
  else
    insert into room_members (room_id, user_id, display_name, role)
    values (v_room.id, v_uid, v_display_name, p_role)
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
      and m.role <> 'viewer'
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

-- Viewers receive but never send: no fake presence, ticks or events.
create or replace function public.is_room_topic_sender(p_topic text)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  v_room_id uuid;
begin
  if p_topic not like 'room:%' then
    return false;
  end if;
  begin
    v_room_id := substring(p_topic from 6)::uuid;
  exception when invalid_text_representation then
    return false;
  end;
  return exists (
    select 1 from room_members
    where room_id = v_room_id and user_id = auth.uid()
      and left_at is null and not kicked and role <> 'viewer'
  );
end;
$$;
revoke execute on function public.is_room_topic_sender(text) from public, anon;
grant execute on function public.is_room_topic_sender(text) to authenticated;

drop policy "room members can send" on realtime.messages;
create policy "room members can send"
on realtime.messages
for insert
to authenticated
with check (public.is_room_topic_sender(realtime.topic()));

-- Web view off (or the room ends): viewers leave. Their pages see the
-- member_change and say the trip has ended for them.
create or replace function public.drop_viewers_when_web_view_off()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce((new.settings->>'web_view')::boolean, false) is not true
     or new.status <> 'active' then
    update room_members
    set left_at = now()
    where room_id = new.id and role = 'viewer' and left_at is null;
  end if;
  return new;
end;
$$;
revoke execute on function public.drop_viewers_when_web_view_off() from public, anon, authenticated;

create trigger rooms_drop_viewers
after update of settings, status on public.rooms
for each row
when (old.settings is distinct from new.settings or old.status is distinct from new.status)
execute function public.drop_viewers_when_web_view_off();
