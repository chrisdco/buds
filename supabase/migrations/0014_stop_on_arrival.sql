-- Share until I get home (docs/product-plan.md, stage 2).
--
-- A room created with settings.stop_on_arrival = true ends by itself when
-- the host reaches their own destination. Checked on the server because the
-- phone is usually in a pocket: background fixes arrive through
-- update_last_seen (often after a cold background relaunch with no room
-- session running), and every one of them updates room_members.last_lat.
-- The app also ends the room as soon as its own arrival detector fires, so
-- in the foreground this is the backstop.

create or replace function public.distance_m(
  lat1 double precision, lng1 double precision,
  lat2 double precision, lng2 double precision
) returns double precision
language sql immutable parallel safe set search_path = ''
as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$;

create or replace function public.stop_on_arrival()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_room public.rooms;
  v_dest public.destinations;
  v_radius double precision;
begin
  -- Cleared positions (retention sweep), already arrived, or moving fast
  -- (driving past home isn't arriving): nothing to do.
  if new.last_lat is null or new.last_lng is null or new.arrived_at is not null
     or coalesce(new.last_speed, 0) > 4 then
    return new;
  end if;

  select * into v_room from public.rooms where id = new.room_id;
  if v_room.status <> 'active'
     or v_room.host_id <> new.user_id
     or coalesce((v_room.settings ->> 'stop_on_arrival')::boolean, false) is not true then
    return new;
  end if;

  select * into v_dest from public.destinations
  where room_id = new.room_id and member_id = new.id;
  if not found then
    return new;
  end if;

  v_radius := coalesce((v_room.settings ->> 'arrival_radius_m')::double precision, 100);
  if public.distance_m(new.last_lat, new.last_lng, v_dest.lat, v_dest.lng) <= v_radius then
    new.arrived_at := now();
    update public.rooms set status = 'ended', ended_at = now()
    where id = v_room.id and status = 'active';
  end if;
  return new;
end;
$$;

revoke all on function public.stop_on_arrival() from public, anon, authenticated;

drop trigger if exists room_members_stop_on_arrival on public.room_members;
create trigger room_members_stop_on_arrival
  before update of last_lat, last_lng on public.room_members
  for each row execute function public.stop_on_arrival();
