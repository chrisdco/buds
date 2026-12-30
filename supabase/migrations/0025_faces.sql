-- Your face, seen by the people you travel with: a drawn one, your initial,
-- or a photo. Until now the choice stayed on your own phone.
--
-- The photo is a 256 px JPEG (about 10 KB) kept in the row itself, not in
-- storage: no bucket, no links that outlive it, and deleting the row is
-- deleting the photo. Tables are RPC-only (RLS on, no policies).

create table public.faces (
  user_id uuid primary key,
  -- 'initial', 'photo', or the number of a drawn face. No row: the face
  -- every phone works out from your id.
  face text not null check (face ~ '^(initial|photo|[0-9]{1,2})$'),
  -- Base64 of a JPEG.
  photo text check (length(photo) between 100 and 60000 and photo ~ '^/9j/[A-Za-z0-9+/]+={0,2}$'),
  -- Changes with every save: phones ask again only for what's new.
  v bigint not null,
  check ((face = 'photo') = (photo is not null))
);
alter table public.faces enable row level security;
revoke all on public.faces from anon, authenticated;

create or replace function public.save_face(p_face text, p_photo text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if p_face = 'auto' then
    delete from faces where user_id = v_uid;
    return jsonb_build_object('ok', true);
  end if;
  insert into faces (user_id, face, photo, v)
  values (v_uid, p_face, p_photo, (extract(epoch from clock_timestamp()) * 1000)::bigint)
  on conflict (user_id) do update set face = excluded.face, photo = excluded.photo, v = excluded.v;
  return jsonb_build_object('ok', true);
exception when check_violation or not_null_violation then
  return jsonb_build_object('ok', false, 'error', 'invalid');
end;
$$;

-- People you've been on a trip with (not as a web viewer, nobody kicked),
-- your saved buds, and whoever has invited you.
create or replace function private.can_see_face(p_me uuid, p_them uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_me = p_them
    or exists (
      select 1 from room_members a join room_members b on b.room_id = a.room_id
      where a.user_id = p_me and b.user_id = p_them
        and not a.kicked and not b.kicked and a.role <> 'viewer'
    )
    or exists (select 1 from buds where owner_id = p_me and bud_id = p_them)
    or exists (select 1 from room_invites where to_id = p_me and from_id = p_them);
$$;

-- p_have is {"<user id>": <version you have, 0 for none>}. Only what differs
-- comes back; v = 0 means no face of their own (or none of your business,
-- which looks the same).
create or replace function public.get_faces(p_have jsonb)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if p_have is null or jsonb_typeof(p_have) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  return jsonb_build_object('ok', true, 'faces', coalesce((
    select jsonb_agg(jsonb_build_object('id', h.key, 'v', coalesce(f.v, 0), 'face', f.face, 'photo', f.photo))
    from (
      select key, value from jsonb_each_text(p_have)
      where key ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      limit 40
    ) h
    left join faces f on f.user_id = h.key::uuid and private.can_see_face(v_uid, f.user_id)
    where coalesce(f.v, 0)::text is distinct from h.value
  ), '[]'::jsonb));
end;
$$;

revoke all on function private.can_see_face(uuid, uuid) from public, anon, authenticated;
revoke all on function public.save_face(text, text), public.get_faces(jsonb) from public, anon;
grant execute on function public.save_face(text, text), public.get_faces(jsonb) to authenticated;

-- Delete my data takes your face too.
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
  delete from faces where user_id = v_uid;

  perform private.poke_photo_cleanup();
  return jsonb_build_object('ok', true);
end;
$$;
