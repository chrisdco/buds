-- Regroup pins (docs/next-features.md §2): a temporary stop in front of the
-- destination ("Pull over at the Shell on NH48"). Everyone routes to it
-- until the host or leader taps Continue; the destination stays as it was.
--
-- Stored on rooms.stop rather than as a destinations row: an app that
-- doesn't know about stops would read a second room-level destination as
-- *the* destination. Older apps simply ignore the new column. The rooms
-- broadcast trigger already sends every update, so no trigger change.
-- One stop at a time for now; event rooms will lift that to a list.

alter table public.rooms add column stop jsonb;

-- Host or Convoy leader only. The server stamps who and when.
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
        'lat', p_lat,
        'lng', p_lng,
        'by', v_uid,
        'at', now()
      )
  where id = p_room_id and status = 'active'
    and (expires_at is null or expires_at > now())
    and (host_id = v_uid or (mode = 'leader' and leader_id = v_uid))
  returning * into v_room;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
end;
$$;
revoke execute on function public.set_stop(uuid, double precision, double precision, text) from public, anon;
grant execute on function public.set_stop(uuid, double precision, double precision, text) to authenticated;

-- Continue: routes go back to the destination.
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
    and (host_id = v_uid or (mode = 'leader' and leader_id = v_uid))
  returning * into v_room;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
end;
$$;
revoke execute on function public.clear_stop(uuid) from public, anon;
grant execute on function public.clear_stop(uuid) to authenticated;
