-- Quick statuses (docs/next-features.md §1): "Need fuel", "Running late
-- 20 min", "At gate 3". Calm, one per person, visible to the whole room.
-- Like SOS (0009) it is a column written only by set_status() as auth.uid(),
-- so a status can't be forged in someone else's name, and the snapshot
-- carries it to late joiners. Expiry (30 min) is read on the client from `at`.

alter table public.room_members add column status jsonb;

-- Set or clear (p_status null) the caller's own status. The kind must be
-- one the app knows; custom text is the "custom" kind, 1-24 characters;
-- minutes only for "late". The server stamps `at`.
create or replace function public.set_status(p_room_id uuid, p_status jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_member room_members;
  v_kind text;
  v_text text;
  v_mins int;
  v_value jsonb;
begin
  if not exists (
    select 1 from rooms
    where id = p_room_id and status = 'active'
      and (expires_at is null or expires_at > now())
  ) then
    return jsonb_build_object('ok', false, 'error', 'room_ended');
  end if;

  if p_status is null or p_status = 'null'::jsonb then
    v_value := null;
  else
    if jsonb_typeof(p_status) <> 'object' then
      return jsonb_build_object('ok', false, 'error', 'bad_status');
    end if;
    v_kind := p_status->>'k';
    if v_kind is null or v_kind not in (
      'fuel', 'puncture', 'breakdown',
      'break', 'food', 'washroom',
      'traffic', 'late',
      'lost', 'waiting', 'parking', 'here_where',
      'battery', 'network',
      'custom'
    ) then
      return jsonb_build_object('ok', false, 'error', 'bad_status');
    end if;
    v_text := nullif(btrim(p_status->>'text'), '');
    if v_kind = 'custom' then
      if v_text is null or char_length(v_text) > 24 then
        return jsonb_build_object('ok', false, 'error', 'bad_status');
      end if;
    else
      v_text := null;
    end if;
    if v_kind = 'late' and jsonb_typeof(p_status->'mins') = 'number' then
      v_mins := (p_status->>'mins')::int;
      if v_mins not in (10, 20, 30) then
        return jsonb_build_object('ok', false, 'error', 'bad_status');
      end if;
    end if;
    v_value := jsonb_strip_nulls(jsonb_build_object(
      'k', v_kind, 'text', v_text, 'mins', v_mins, 'at', now()
    ));
  end if;

  update room_members
  set status = v_value
  where room_id = p_room_id and user_id = v_uid
    and left_at is null and not kicked and role = 'traveler'
  returning * into v_member;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_member');
  end if;
  return jsonb_build_object('ok', true, 'member', to_jsonb(v_member));
end;
$$;
revoke execute on function public.set_status(uuid, jsonb) from public, anon;
grant execute on function public.set_status(uuid, jsonb) to authenticated;

-- Status changes broadcast too (still not last_seen-only updates).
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
)
execute function public.broadcast_room_table_changes();
