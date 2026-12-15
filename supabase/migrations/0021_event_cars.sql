-- Event rooms, part E3 (docs/next-features.md §4): cars. An event's people
-- ride in cars; each car has at most one driver. The car list lives on the
-- room (rooms.cars, jsonb [{id, name}]) so it reaches everyone through the
-- room broadcast; who's in which car lives on the member row.
-- Anyone can join a car or say they're driving; the host and co-hosts can
-- add, rename and remove cars and move anyone.

alter table public.rooms add column cars jsonb not null default '[]'::jsonb;
alter table public.room_members
  add column car_id text,
  add column car_role text check (car_role in ('driver', 'passenger'));

create or replace function public.add_event_car(p_room_id uuid, p_name text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := left(btrim(coalesce(p_name, '')), 40);
  v_id text := substr(md5(gen_random_uuid()::text), 1, 8);
  v_room rooms;
begin
  if not private.is_room_manager(p_room_id, v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  if v_name = '' then
    return jsonb_build_object('ok', false, 'error', 'bad_name');
  end if;
  update rooms set cars = cars || jsonb_build_array(jsonb_build_object('id', v_id, 'name', v_name))
  where id = p_room_id and kind = 'event' and status = 'active' and jsonb_array_length(cars) < 12
  returning * into v_room;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'too_many_cars');
  end if;
  return jsonb_build_object('ok', true, 'car_id', v_id, 'room', to_jsonb(v_room));
end;
$$;

create or replace function public.remove_event_car(p_room_id uuid, p_car_id text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not private.is_room_manager(p_room_id, v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  update rooms
  set cars = coalesce((select jsonb_agg(c) from jsonb_array_elements(cars) c where c ->> 'id' <> p_car_id), '[]'::jsonb)
  where id = p_room_id and kind = 'event';
  update room_members set car_id = null, car_role = null where room_id = p_room_id and car_id = p_car_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Put someone in a car (or out of one, p_car_id null). Yourself: anyone.
-- Someone else: host or co-host. Driving demotes the car's old driver.
create or replace function public.set_member_car(
  p_room_id uuid,
  p_user_id uuid,
  p_car_id text default null,
  p_driver boolean default false
)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if p_user_id <> v_uid and not private.is_room_manager(p_room_id, v_uid) then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  if p_car_id is not null and not exists (
    select 1 from rooms r, jsonb_array_elements(r.cars) c
    where r.id = p_room_id and r.kind = 'event' and c ->> 'id' = p_car_id
  ) then
    return jsonb_build_object('ok', false, 'error', 'bad_car');
  end if;
  if p_car_id is not null and p_driver then
    update room_members set car_role = 'passenger'
    where room_id = p_room_id and car_id = p_car_id and car_role = 'driver' and user_id <> p_user_id;
  end if;
  update room_members
  set car_id = p_car_id,
      car_role = case when p_car_id is null then null when p_driver then 'driver' else 'passenger' end
  where room_id = p_room_id and user_id = p_user_id and left_at is null and not kicked and role = 'traveler';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.add_event_car(uuid, text) from public, anon;
revoke execute on function public.remove_event_car(uuid, text) from public, anon;
revoke execute on function public.set_member_car(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.add_event_car(uuid, text) to authenticated;
grant execute on function public.remove_event_car(uuid, text) to authenticated;
grant execute on function public.set_member_car(uuid, uuid, text, boolean) to authenticated;

-- Car changes broadcast like the other member fields.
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
  or old.car_id     is distinct from new.car_id
  or old.car_role   is distinct from new.car_role
)
execute function public.broadcast_room_table_changes();
