-- Event rooms, part E1 (docs/next-features.md §4): a room joined once for a
-- day or a weekend, with an itinerary of stops. One stop is current at a
-- time and is written to the room's destination row, so routing, arrival,
-- map pins and the web viewer work as they do for any trip. "Next stop"
-- (host or co-host) moves everyone on: the next stop becomes the
-- destination, arrivals reset, any regroup stop clears.
--
-- Stops are added as you go; the first is required (start_event). The
-- itinerary lives on rooms.itinerary (jsonb array of {label, lat, lng, at?})
-- so older apps, which don't know about it, see an ordinary room.

alter table public.rooms
  add column kind text not null default 'trip' check (kind in ('trip','event')),
  add column itinerary jsonb not null default '[]'::jsonb,
  add column current_stop_idx int;

alter table public.room_members
  add column is_cohost boolean not null default false;

-- Internal helpers live outside the API schema: not callable over
-- PostgREST and not in the generated client types.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Host or co-host of an active room. Co-hosts manage the itinerary and the
-- regroup stop; everything else stays host-only.
create or replace function private.is_room_manager(p_room_id uuid, p_uid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from rooms r
    where r.id = p_room_id and r.status = 'active'
      and (r.host_id = p_uid
           or exists (select 1 from room_members m
                      where m.room_id = r.id and m.user_id = p_uid
                        and m.is_cohost and m.left_at is null and not m.kicked))
  );
$$;
revoke execute on function private.is_room_manager(uuid, uuid) from public, anon, authenticated;

-- One validated stop object, or null.
create or replace function private.event_stop_json(
  p_label text, p_lat double precision, p_lng double precision, p_at timestamptz
) returns jsonb
language sql immutable set search_path = public
as $$
  select case
    when p_lat is null or p_lng is null
      or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180
      or (abs(p_lat) < 0.0001 and abs(p_lng) < 0.0001) then null
    else jsonb_strip_nulls(jsonb_build_object(
      'label', left(coalesce(nullif(btrim(p_label), ''), 'Stop'), 80),
      'lat', p_lat, 'lng', p_lng, 'at', p_at))
  end;
$$;
revoke execute on function private.event_stop_json(text, double precision, double precision, timestamptz) from public, anon, authenticated;

-- Point the room's destination at itinerary[idx] and start that leg.
create or replace function private.event_go_to(p_room_id uuid, p_idx int, p_uid uuid)
returns rooms
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_room rooms;
  v_stop jsonb;
begin
  select * into v_room from rooms where id = p_room_id for update;
  v_stop := v_room.itinerary -> p_idx;
  insert into destinations (room_id, member_id, label, lat, lng, created_by)
  values (p_room_id, null, v_stop->>'label', (v_stop->>'lat')::float8, (v_stop->>'lng')::float8, p_uid)
  on conflict (room_id, member_id)
  do update set lat = excluded.lat, lng = excluded.lng, label = excluded.label,
                created_by = excluded.created_by, created_at = now();
  update room_members set arrived_at = null
  where room_id = p_room_id and arrived_at is not null;
  update rooms set current_stop_idx = p_idx, stop = null
  where id = p_room_id
  returning * into v_room;
  return v_room;
end;
$$;
revoke execute on function private.event_go_to(uuid, int, uuid) from public, anon, authenticated;

-- Turn a fresh room into an event with its first stop (host only, once).
create or replace function public.start_event(
  p_room_id uuid, p_label text, p_lat double precision, p_lng double precision,
  p_at timestamptz default null
) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_stop jsonb := private.event_stop_json(p_label, p_lat, p_lng, p_at);
  v_room rooms;
begin
  if v_stop is null then
    return jsonb_build_object('ok', false, 'error', 'bad_stop');
  end if;
  update rooms set kind = 'event', itinerary = jsonb_build_array(v_stop)
  where id = p_room_id and host_id = v_uid and status = 'active'
    and kind = 'trip' and itinerary = '[]'::jsonb
  returning * into v_room;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  v_room := private.event_go_to(p_room_id, 0, v_uid);
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
end;
$$;

-- Add a stop at the end of the itinerary (host or co-host). At most 20.
create or replace function public.add_event_stop(
  p_room_id uuid, p_label text, p_lat double precision, p_lng double precision,
  p_at timestamptz default null
) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_stop jsonb := private.event_stop_json(p_label, p_lat, p_lng, p_at);
  v_room rooms;
begin
  if v_stop is null then
    return jsonb_build_object('ok', false, 'error', 'bad_stop');
  end if;
  if not private.is_room_manager(p_room_id, v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  update rooms set itinerary = itinerary || jsonb_build_array(v_stop)
  where id = p_room_id and kind = 'event' and jsonb_array_length(itinerary) < 20
  returning * into v_room;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'too_many_stops');
  end if;
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
end;
$$;

-- Remove an upcoming stop (not the current one or one already done).
create or replace function public.remove_event_stop(p_room_id uuid, p_idx int)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room rooms;
begin
  if not private.is_room_manager(p_room_id, v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  update rooms set itinerary = itinerary - p_idx
  where id = p_room_id and kind = 'event'
    and p_idx > coalesce(current_stop_idx, -1)
    and p_idx < jsonb_array_length(itinerary)
  returning * into v_room;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'bad_stop');
  end if;
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
end;
$$;

-- Move everyone on to the next stop (host or co-host). p_from_idx must be
-- the stop the caller sees as current, so two taps don't skip a stop.
create or replace function public.next_event_stop(p_room_id uuid, p_from_idx int)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room rooms;
begin
  if not private.is_room_manager(p_room_id, v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  select * into v_room from rooms where id = p_room_id for update;
  if v_room.kind <> 'event' or v_room.current_stop_idx is distinct from p_from_idx then
    return jsonb_build_object('ok', false, 'error', 'stale');
  end if;
  if p_from_idx + 1 >= jsonb_array_length(v_room.itinerary) then
    return jsonb_build_object('ok', false, 'error', 'no_next_stop');
  end if;
  v_room := private.event_go_to(p_room_id, p_from_idx + 1, v_uid);
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
end;
$$;

-- Host names or drops a co-host (a traveler still in the room).
create or replace function public.set_cohost(p_room_id uuid, p_user_id uuid, p_on boolean)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member room_members;
begin
  if not exists (select 1 from rooms where id = p_room_id and host_id = v_uid and status = 'active') then
    return jsonb_build_object('ok', false, 'error', 'not_host');
  end if;
  update room_members set is_cohost = coalesce(p_on, false)
  where room_id = p_room_id and user_id = p_user_id and user_id <> v_uid
    and role = 'traveler' and left_at is null and not kicked
  returning * into v_member;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;
  return jsonb_build_object('ok', true, 'member', to_jsonb(v_member));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'start_event(uuid, text, double precision, double precision, timestamptz)',
    'add_event_stop(uuid, text, double precision, double precision, timestamptz)',
    'remove_event_stop(uuid, int)',
    'next_event_stop(uuid, int)',
    'set_cohost(uuid, uuid, boolean)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Regroup stops: co-hosts too (replaces 0018's host-or-leader check).
create or replace function public.set_stop(
  p_room_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_label text default 'Regroup'
) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room rooms;
begin
  if p_lat is null or p_lng is null
     or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180
     or (abs(p_lat) < 0.0001 and abs(p_lng) < 0.0001) then
    return jsonb_build_object('ok', false, 'error', 'bad_stop');
  end if;
  update rooms
  set stop = jsonb_build_object(
        'label', left(coalesce(nullif(btrim(p_label), ''), 'Regroup'), 80),
        'lat', p_lat, 'lng', p_lng, 'by', v_uid, 'at', now())
  where id = p_room_id and status = 'active'
    and (expires_at is null or expires_at > now())
    and (private.is_room_manager(p_room_id, v_uid) or (mode = 'leader' and leader_id = v_uid))
  returning * into v_room;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
end;
$$;

create or replace function public.clear_stop(p_room_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room rooms;
begin
  update rooms
  set stop = null
  where id = p_room_id and status = 'active'
    and (private.is_room_manager(p_room_id, v_uid) or (mode = 'leader' and leader_id = v_uid))
  returning * into v_room;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
end;
$$;

-- Co-host changes broadcast like the other member fields.
drop trigger room_members_broadcast_update on public.room_members;
create trigger room_members_broadcast_update
after update on public.room_members
for each row
when (
  old.display_name is distinct from new.display_name
  or old.role       is distinct from new.role
  or old.sharing    is distinct from new.sharing
  or old.arrived_at is distinct from new.arrived_at
  or old.left_at    is distinct from new.left_at
  or old.kicked     is distinct from new.kicked
  or old.sos_at     is distinct from new.sos_at
  or old.status     is distinct from new.status
  or old.is_cohost  is distinct from new.is_cohost
)
execute function public.broadcast_room_table_changes();
