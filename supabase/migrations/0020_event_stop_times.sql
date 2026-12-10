-- Event rooms, part E2 (docs/next-features.md §4): planned times on stops,
-- for "Leave by 7:10 to make the 7:30 reception" and leg reminders. Host
-- or co-host; the current stop or an upcoming one; null clears the time.

create or replace function public.set_event_stop_time(p_room_id uuid, p_idx int, p_at timestamptz default null)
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
  if p_at is not null and (p_at < now() - interval '1 day' or p_at > now() + interval '30 days') then
    return jsonb_build_object('ok', false, 'error', 'bad_stop');
  end if;
  update rooms
  set itinerary = case
        when p_at is null then jsonb_set(itinerary, array[p_idx::text], (itinerary -> p_idx) - 'at')
        else jsonb_set(itinerary, array[p_idx::text, 'at'], to_jsonb(p_at))
      end
  where id = p_room_id and kind = 'event'
    and p_idx >= coalesce(current_stop_idx, 0)
    and p_idx < jsonb_array_length(itinerary)
  returning * into v_room;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'bad_stop');
  end if;
  return jsonb_build_object('ok', true, 'room', to_jsonb(v_room));
end;
$$;
revoke execute on function public.set_event_stop_time(uuid, int, timestamptz) from public, anon;
grant execute on function public.set_event_stop_time(uuid, int, timestamptz) to authenticated;
