-- Trip photos: one private album per trip, gone 7 days after it ends
-- (docs/next-features.md). Files live in the private bucket `trip-photos` as
-- <room>/<photo>.jpg (1600 px) and <room>/<photo>_t.jpg (400 px).
--
-- One rule holds it together: a file is readable only while its row exists.
-- Deleting the row, by anyone and for any reason (taken back, expired,
-- delete_my_data, the room going), makes the photo unreadable at once and
-- queues both files in private.photo_trash. The `photo-cleanup` function
-- then deletes them through the Storage API: deleting storage rows in SQL
-- would leave the files behind.
--
-- Off until app_config has that function's address, so an album can never
-- be opened that nothing would clean up. Set by hand per project:
--   insert into app_config (key, value) values
--     ('photos', '{"url": "https://<ref>.supabase.co/functions/v1/photo-cleanup"}');

create table public.trip_photos (
  id uuid primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null,
  by_name text not null,
  w int not null check (w between 1 and 4000),
  h int not null check (h between 1 and 4000),
  -- False from asking for a place until both files are up.
  ready boolean not null default false,
  created_at timestamptz not null default now()
);
create index trip_photos_room_idx on public.trip_photos (room_id, created_at);
create index trip_photos_user_idx on public.trip_photos (user_id);
alter table public.trip_photos enable row level security;
revoke all on public.trip_photos from anon, authenticated;

create table public.trip_photo_reports (
  photo_id uuid not null references public.trip_photos (id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (photo_id, user_id)
);
alter table public.trip_photo_reports enable row level security;
revoke all on public.trip_photo_reports from anon, authenticated;

create table private.photo_trash (
  path text primary key,
  at timestamptz not null default now()
);

create or replace function private.trash_photo()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into private.photo_trash (path) values
    (old.room_id || '/' || old.id || '.jpg'),
    (old.room_id || '/' || old.id || '_t.jpg')
  on conflict do nothing;
  return null;
end;
$$;
create trigger trip_photos_trash
after delete on public.trip_photos
for each row execute function private.trash_photo();

-- On the trip: in it now or left it, but not kicked, and not a web viewer.
create or replace function private.was_on_trip(p_room_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from room_members
    where room_id = p_room_id and user_id = (select auth.uid())
      and not kicked and role <> 'viewer'
  );
$$;

-- When a trip's album goes. Null while the trip is on.
create or replace function private.album_until(p_room rooms)
returns timestamptz
language sql immutable
as $$
  select case when (p_room).status = 'ended' then coalesce((p_room).ended_at, (p_room).created_at) + interval '7 days' end;
$$;

-- What the storage policies ask. A path that isn't ours is just false.
create or replace function public.trip_photo_access(p_path text, p_write boolean)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  v_photo trip_photos;
begin
  if p_path !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(_t)?\.jpg$' then
    return false;
  end if;
  select * into v_photo from trip_photos
  where id = substring(p_path from 38 for 36)::uuid and room_id = left(p_path, 36)::uuid;
  if v_photo.id is null then
    return false;
  end if;
  if p_write then
    return v_photo.user_id = (select auth.uid()) and not v_photo.ready;
  end if;
  return (v_photo.ready or v_photo.user_id = (select auth.uid())) and private.was_on_trip(v_photo.room_id);
end;
$$;
revoke all on function public.trip_photo_access(text, boolean) from public, anon;
grant execute on function public.trip_photo_access(text, boolean) to authenticated;

-- The bucket. Skipped where storage isn't running (the local test stack).
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage is off: skipping the trip-photos bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('trip-photos', 'trip-photos', false, 1500000, array['image/jpeg'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  -- No update or delete policy: photos change only through the functions below.
  create policy trip_photos_read on storage.objects for select to authenticated
    using (bucket_id = 'trip-photos' and public.trip_photo_access(name, false));
  create policy trip_photos_add on storage.objects for insert to authenticated
    with check (bucket_id = 'trip-photos' and public.trip_photo_access(name, true));
end
$$;

-- Ask the function to empty the trash. Harmless to call often.
create or replace function private.poke_photo_cleanup()
returns void
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_url text;
begin
  select value->>'url' into v_url from app_config where key = 'photos';
  if v_url is not null and exists (select 1 from private.photo_trash) then
    perform net.http_post(url := v_url, body := '{}'::jsonb);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- What the app calls
-- ---------------------------------------------------------------------------

create or replace function public.trip_album(p_room_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room rooms;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if not exists (select 1 from app_config where key = 'photos' and value->>'url' is not null) then
    return jsonb_build_object('ok', false, 'error', 'photos_off');
  end if;
  select * into v_room from rooms where id = p_room_id;
  -- Same answer for "no such trip" and "not yours".
  if v_room.id is null or not private.was_on_trip(p_room_id) then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;
  return jsonb_build_object(
    'ok', true,
    'until', private.album_until(v_room),
    'open', coalesce(private.album_until(v_room) > now(), true),
    'host', v_room.host_id = v_uid,
    'mine_max', 20,
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'user_id', p.user_id, 'by', p.by_name, 'w', p.w, 'h', p.h, 'at', p.created_at
      ) order by p.created_at, p.id)
      from trip_photos p
      where p.room_id = p_room_id and p.ready
        and not exists (select 1 from trip_photo_reports r where r.photo_id = p.id and r.user_id = v_uid)
    ), '[]'::jsonb)
  );
end;
$$;

-- Step 1 of adding: take a place. The phone picks the id, so asking again
-- after a lost answer is the same request.
create or replace function public.add_trip_photo(p_room_id uuid, p_id uuid, p_w int, p_h int)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_room rooms;
  v_name text;
  v_photo trip_photos;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if not exists (select 1 from app_config where key = 'photos' and value->>'url' is not null) then
    return jsonb_build_object('ok', false, 'error', 'photos_off');
  end if;
  if p_id is null or p_w is null or p_h is null or p_w not between 1 and 4000 or p_h not between 1 and 4000 then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  -- One at a time per trip, or two phones could both take the last place.
  select * into v_room from rooms where id = p_room_id for update;
  if v_room.id is null or not private.was_on_trip(p_room_id) then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;
  if private.album_until(v_room) <= now() then
    return jsonb_build_object('ok', false, 'error', 'album_closed');
  end if;
  select * into v_photo from trip_photos where id = p_id;
  if v_photo.id is not null then
    if v_photo.user_id = v_uid and v_photo.room_id = p_room_id then
      return jsonb_build_object('ok', true, 'ready', v_photo.ready);
    end if;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if (select count(*) from trip_photos where room_id = p_room_id and user_id = v_uid) >= 20 then
    return jsonb_build_object('ok', false, 'error', 'too_many_mine');
  end if;
  -- The second guard keeps the whole project inside its storage.
  if (select count(*) from trip_photos where room_id = p_room_id) >= 100
     or (select count(*) from trip_photos) >= 2500 then
    return jsonb_build_object('ok', false, 'error', 'album_full');
  end if;
  select display_name into v_name from room_members where room_id = p_room_id and user_id = v_uid;
  insert into trip_photos (id, room_id, user_id, by_name, w, h) values (p_id, p_room_id, v_uid, v_name, p_w, p_h);
  return jsonb_build_object('ok', true, 'ready', false);
end;
$$;

-- Step 2, once both files are up: everyone sees it.
create or replace function public.finish_trip_photo(p_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_photo trip_photos;
  v_files int;
begin
  select * into v_photo from trip_photos where id = p_id and user_id = auth.uid();
  if v_photo.id is null or not private.was_on_trip(v_photo.room_id) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if to_regclass('storage.objects') is not null then
    select count(*) into v_files from storage.objects
    where bucket_id = 'trip-photos'
      and name in (v_photo.room_id || '/' || p_id || '.jpg', v_photo.room_id || '/' || p_id || '_t.jpg');
    if v_files < 2 then
      return jsonb_build_object('ok', false, 'error', 'not_uploaded');
    end if;
  end if;
  update trip_photos set ready = true where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Yours, or anyone's if you host.
create or replace function public.remove_trip_photo(p_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  delete from trip_photos p
  where p.id = p_id
    and (p.user_id = v_uid or exists (select 1 from rooms r where r.id = p.room_id and r.host_id = v_uid));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  perform private.poke_photo_cleanup();
  return jsonb_build_object('ok', true);
end;
$$;

-- Gone for you at once; two people reporting takes it down for everyone.
create or replace function public.report_trip_photo(p_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_photo trip_photos;
begin
  select * into v_photo from trip_photos where id = p_id;
  if v_photo.id is null or v_photo.user_id = v_uid or not private.was_on_trip(v_photo.room_id) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  insert into trip_photo_reports (photo_id, user_id) values (p_id, v_uid) on conflict do nothing;
  if (select count(*) from trip_photo_reports where photo_id = p_id) >= 2 then
    delete from trip_photos where id = p_id;
    perform private.poke_photo_cleanup();
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Called by the function with the service key: what to delete, then what went.
create or replace function public.take_photo_trash(p_done text[] default '{}')
returns setof text
language sql volatile security definer set search_path = public
as $$
  delete from private.photo_trash where path = any (p_done);
  select path from private.photo_trash where not (path = any (p_done)) order by at limit 200;
$$;

create or replace function private.expire_trip_photos()
returns void
language plpgsql volatile security definer set search_path = public
as $$
begin
  delete from trip_photos p using rooms r
  where r.id = p.room_id
    and (private.album_until(r) <= now()
      -- A trip nobody ends still can't keep photos for good.
      or p.created_at < now() - interval '30 days'
      -- Uploads that never finished.
      or (not p.ready and p.created_at < now() - interval '1 hour'));
  perform private.poke_photo_cleanup();
end;
$$;
select cron.schedule('buds-photo-expiry', '41 * * * *', $$ select private.expire_trip_photos() $$);

revoke all on function private.trash_photo(), private.was_on_trip(uuid), private.album_until(rooms),
  private.poke_photo_cleanup(), private.expire_trip_photos() from public, anon, authenticated;
revoke all on function public.trip_album(uuid), public.add_trip_photo(uuid, uuid, int, int),
  public.finish_trip_photo(uuid), public.remove_trip_photo(uuid), public.report_trip_photo(uuid),
  public.take_photo_trash(text[]) from public, anon, authenticated;
grant execute on function public.trip_album(uuid), public.add_trip_photo(uuid, uuid, int, int),
  public.finish_trip_photo(uuid), public.remove_trip_photo(uuid), public.report_trip_photo(uuid) to authenticated;
grant execute on function public.take_photo_trash(text[]) to service_role;

-- Delete my data takes your photos back from every trip.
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

  delete from trip_photos where user_id = v_uid;
  delete from trip_photo_reports where user_id = v_uid;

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

  perform private.poke_photo_cleanup();
  return jsonb_build_object('ok', true);
end;
$$;
