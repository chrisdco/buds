-- A browser guest (0024) who closes the page never says goodbye: they stay on
-- the trip, and the last saved position stayed with them until it ended. A
-- trip without an end time could keep it for good. An open page saves one
-- every minute, so an hour of silence means it's closed or behind a locked
-- screen. Forget where they were then; they stay on the trip, and opening the
-- link again puts them back on the map.
--
-- The app isn't touched: it shares with the screen off, and its quiet hours
-- (a tunnel, a flat battery) are when the last position matters most.

create or replace function public.clear_stale_positions()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.room_members m
  set last_lat = null,
      last_lng = null,
      last_heading = null,
      last_speed = null
  where m.last_lat is not null
    and (
      (m.left_at is not null and m.left_at < now() - interval '10 minutes')
      or (m.via_web and m.last_seen_at < now() - interval '1 hour')
      or exists (
        select 1 from public.rooms r
        where r.id = m.room_id
          and r.status = 'ended'
          and coalesce(r.ended_at, now()) < now() - interval '10 minutes'
      )
    );
$$;
