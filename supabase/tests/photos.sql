-- Trip photos (0023), end to end, against a stand-in for the storage schema
-- (the local stack runs without it). Rolled back. Needs the admin role:
--   docker exec -i supabase_db_buds psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/photos.sql
begin;
create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated, postgres;
grant select, insert, delete on storage.objects to authenticated, postgres;
drop policy if exists trip_photos_read on storage.objects;
drop policy if exists trip_photos_add on storage.objects;
create policy trip_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'trip-photos' and public.trip_photo_access(name, false));
create policy trip_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-photos' and public.trip_photo_access(name, true));

create function pg_temp.act(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
-- How many files this person can read, and whether they can write one.
create function pg_temp.sees(p_user text) returns int language plpgsql as $$
declare n int; begin
  perform pg_temp.act(p_user); set local role authenticated;
  select count(*) into n from storage.objects; reset role; return n;
end $$;
create function pg_temp.writes(p_user text, p_path text) returns boolean language plpgsql as $$
begin
  perform pg_temp.act(p_user); set local role authenticated;
  begin insert into storage.objects values ('trip-photos', p_path);
  exception when insufficient_privilege then reset role; return false; end;
  reset role; return true;
end $$;

do $t$
declare
  a text := '11111111-1111-1111-1111-111111111111'; b text := '22222222-2222-2222-2222-222222222222';
  c text := '33333333-3333-3333-3333-333333333333'; d text := '44444444-4444-4444-4444-444444444444';
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); p3 uuid := gen_random_uuid();
  r uuid; code text; v jsonb;
begin
  delete from app_config where key = 'photos';
  perform pg_temp.act(a);
  v := create_room(p_name => 'Album', p_display_name => 'Alice', p_mode => 'converge');
  r := (v->'room'->>'id')::uuid; code := v->'room'->>'code';
  perform pg_temp.act(b); perform join_room(code, 'Bob');
  perform pg_temp.act(c); perform join_room(code, 'Carol');

  -- Off until cleanup is set up.
  if trip_album(r)->>'error' <> 'photos_off' or add_trip_photo(r, p1, 10, 10)->>'error' <> 'photos_off' then raise exception 'on without cleanup'; end if;
  insert into app_config (key, value) values ('photos', '{"url": "http://127.0.0.1:9/none"}');

  -- Not on the trip: nothing.
  perform pg_temp.act(d);
  if trip_album(r)->>'error' <> 'not_member' or add_trip_photo(r, p1, 10, 10)->>'error' <> 'not_member' then raise exception 'stranger got in'; end if;

  -- Adding: a place, two files, then visible.
  if pg_temp.writes(b, r || '/' || p1 || '.jpg') then raise exception 'wrote without a place'; end if;
  perform pg_temp.act(b);
  if not (add_trip_photo(r, p1, 1600, 1200)->>'ok')::boolean then raise exception 'add failed'; end if;
  if not (add_trip_photo(r, p1, 1600, 1200)->>'ok')::boolean then raise exception 'asking twice failed'; end if;
  if finish_trip_photo(p1)->>'error' <> 'not_uploaded' then raise exception 'finished without files'; end if;
  if pg_temp.writes(c, r || '/' || p1 || '.jpg') then raise exception 'wrote into someone else''s place'; end if;
  if pg_temp.writes(b, r || '/x.jpg') or pg_temp.writes(b, r || '/' || p1 || '.png') then raise exception 'odd path allowed'; end if;
  if not pg_temp.writes(b, r || '/' || p1 || '.jpg') or not pg_temp.writes(b, r || '/' || p1 || '_t.jpg') then raise exception 'owner could not write'; end if;
  if pg_temp.sees(c) <> 0 then raise exception 'seen before ready'; end if;
  perform pg_temp.act(b); perform finish_trip_photo(p1);
  if pg_temp.sees(c) <> 2 or pg_temp.sees(d) <> 0 then raise exception 'read rules wrong'; end if;
  if pg_temp.writes(b, r || '/' || p1 || '.jpg') then raise exception 'replaced a finished photo'; end if;
  perform pg_temp.act(c); v := trip_album(r);
  if jsonb_array_length(v->'photos') <> 1 or v->'photos'->0->>'by' <> 'Bob' or v->>'until' is not null then raise exception 'album wrong: %', v; end if;

  -- Someone else can't remove it; reporting hides it for you only; two do for all.
  if remove_trip_photo(p1)->>'error' <> 'not_found' then raise exception 'carol removed bob''s'; end if;
  perform report_trip_photo(p1);
  if jsonb_array_length(trip_album(r)->'photos') <> 0 then raise exception 'still shown after report'; end if;
  perform pg_temp.act(b);
  if report_trip_photo(p1)->>'error' <> 'not_found' then raise exception 'reported own'; end if;
  if jsonb_array_length(trip_album(r)->'photos') <> 1 then raise exception 'one report took it down'; end if;
  perform pg_temp.act(a); perform report_trip_photo(p1);
  if exists (select 1 from trip_photos where id = p1) then raise exception 'two reports did nothing'; end if;
  if (select count(*) from private.photo_trash where path like r || '/%') <> 2 then raise exception 'files not queued'; end if;
  if pg_temp.sees(b) <> 0 then raise exception 'readable after removal'; end if;

  -- The host can remove; the list empties once the files are gone.
  perform pg_temp.act(c); perform add_trip_photo(r, p2, 10, 10);
  perform pg_temp.act(a);
  if not (remove_trip_photo(p2)->>'ok')::boolean then raise exception 'host could not remove'; end if;
  if exists (select 1 from take_photo_trash(array(select path from private.photo_trash))) then raise exception 'trash not emptied'; end if;

  -- Twenty each.
  perform pg_temp.act(c);
  for i in 1..20 loop perform add_trip_photo(r, gen_random_uuid(), 10, 10); end loop;
  if add_trip_photo(r, gen_random_uuid(), 10, 10)->>'error' <> 'too_many_mine' then raise exception 'no limit'; end if;

  -- Left: still sees it. Kicked: not.
  perform pg_temp.act(b); perform add_trip_photo(r, p3, 10, 10);
  perform pg_temp.writes(b, r || '/' || p3 || '.jpg'); perform pg_temp.writes(b, r || '/' || p3 || '_t.jpg');
  perform pg_temp.act(b); perform finish_trip_photo(p3); perform leave_room(r);
  if not (trip_album(r)->>'ok')::boolean then raise exception 'left, lost the album'; end if;
  update room_members set kicked = true where room_id = r and user_id = c::uuid;
  perform pg_temp.act(c);
  if trip_album(r)->>'error' <> 'not_member' or pg_temp.sees(c) <> 0 then raise exception 'kicked still sees'; end if;

  -- Unfinished uploads go after an hour, everything 7 days after the end.
  update trip_photos set created_at = now() - interval '2 hours' where room_id = r;
  perform private.expire_trip_photos();
  if (select count(*) from trip_photos where room_id = r) <> 1 then raise exception 'unfinished kept'; end if;
  update rooms set status = 'ended', ended_at = now() - interval '6 days' where id = r;
  perform private.expire_trip_photos();
  perform pg_temp.act(a); v := trip_album(r);
  if jsonb_array_length(v->'photos') <> 1 or not (v->>'open')::boolean then raise exception 'gone too early: %', v; end if;
  update rooms set ended_at = now() - interval '7 days 1 minute' where id = r;
  if add_trip_photo(r, gen_random_uuid(), 10, 10)->>'error' <> 'album_closed' then raise exception 'added after closing'; end if;
  perform private.expire_trip_photos();
  if exists (select 1 from trip_photos where room_id = r) then raise exception 'kept past 7 days'; end if;

  -- Delete my data, and the room itself going, both queue the files.
  update rooms set status = 'active', ended_at = null where id = r;
  delete from private.photo_trash;
  perform pg_temp.act(a); perform add_trip_photo(r, gen_random_uuid(), 10, 10); perform delete_my_data();
  if exists (select 1 from trip_photos where user_id = a::uuid) or (select count(*) from private.photo_trash) <> 2 then raise exception 'delete_my_data left photos'; end if;
  insert into trip_photos (id, room_id, user_id, by_name, w, h) values (gen_random_uuid(), r, b::uuid, 'Bob', 1, 1);
  delete from rooms where id = r;
  if (select count(*) from private.photo_trash) <> 4 then raise exception 'room deleted, files orphaned'; end if;

  -- Nothing readable directly, and the trash list is not for phones.
  if has_table_privilege('authenticated', 'trip_photos', 'select')
     or has_function_privilege('authenticated', 'take_photo_trash(text[])', 'execute')
     or has_function_privilege('anon', 'trip_album(uuid)', 'execute') then raise exception 'open door'; end if;
  raise notice 'PHOTOS OK';
end
$t$;
rollback;
