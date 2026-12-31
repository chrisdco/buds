-- End-to-end smoke test for the RPC layer. Runs against a local stack:
--   npx supabase db reset
--   Get-Content supabase/tests/smoke.sql -Raw | docker exec -i supabase_db_buds psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f -
-- Simulates three anonymous users by switching request.jwt.claims, walks the
-- whole room lifecycle, and raises (non-zero exit) on any unexpected result.
-- Everything is rolled back at the end.

begin;

do $smoke$
declare
  alice constant text := '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
  bob   constant text := '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';
  carol constant text := '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';
  v jsonb;
  v_code text;
  v_room uuid;
  v_room4 uuid;
  v_invite uuid;
  v_code2 text;
  v_room2 uuid;
  v_room3 uuid;
  v_member3 uuid;
begin
  -- Alice creates a room with a traveler limit of 2
  perform set_config('request.jwt.claims', alice, true);
  v := public.create_room('Smoke trip', 'Alice', 'converge', 2);
  if not (v->>'ok')::boolean then raise exception 'create_room failed: %', v; end if;
  v_code := v->'room'->>'code';
  v_room := (v->'room'->>'id')::uuid;
  if length(v_code) <> 6 then raise exception 'bad room code: %', v_code; end if;
  if (v->'member'->>'role') <> 'traveler' then raise exception 'host not traveler: %', v; end if;

  -- create_room rejects an invalid mode with a typed error
  v := public.create_room('Bad', 'Alice', 'warp');
  if (v->>'ok')::boolean or v->>'error' <> 'bad_mode' then
    raise exception 'expected bad_mode, got %', v;
  end if;

  -- Bob joins as traveler (fills the room) — regression check for the FOUND
  -- clobbering bug: member must be non-null for a brand-new join
  perform set_config('request.jwt.claims', bob, true);
  v := public.join_room(v_code, 'Bob', 'traveler');
  if not (v->>'ok')::boolean then raise exception 'join_room failed: %', v; end if;
  if v->'member'->>'id' is null or v->'member' = 'null'::jsonb then
    raise exception 'join_room returned null member: %', v;
  end if;

  -- joining again is idempotent
  v := public.join_room(v_code, 'Bob', 'traveler');
  if not (v->>'ok')::boolean then raise exception 'rejoin not idempotent: %', v; end if;

  -- a wrong code yields bad_code
  v := public.join_room('ZZZZZZ', 'Bob', 'traveler');
  if v->>'error' is distinct from 'bad_code' then raise exception 'expected bad_code, got %', v; end if;

  -- blank display names are rejected with a typed error (new identity Eve)
  perform set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated"}', true);
  v := public.join_room(v_code, '', 'spectator');
  if v->>'error' is distinct from 'bad_display_name' then raise exception 'expected bad_display_name, got %', v; end if;

  -- Carol can't join as traveler (room full), but can spectate
  perform set_config('request.jwt.claims', carol, true);
  v := public.join_room(v_code, 'Carol', 'traveler');
  if v->>'error' is distinct from 'room_full' then raise exception 'expected room_full, got %', v; end if;
  v := public.join_room(v_code, 'Carol', 'spectator');
  if not (v->>'ok')::boolean then raise exception 'spectator join failed: %', v; end if;

  -- Bob (not host) cannot set the room-level destination
  perform set_config('request.jwt.claims', bob, true);
  v := public.set_destination(v_room, 48.2082, 16.3738, 'Meet', null);
  if (v->>'ok')::boolean then raise exception 'non-host set room destination'; end if;

  -- the host can; doing it twice upserts rather than erroring
  perform set_config('request.jwt.claims', alice, true);
  v := public.set_destination(v_room, 48.2082, 16.3738, 'Meet', null);
  if not (v->>'ok')::boolean then raise exception 'host set_destination failed: %', v; end if;
  v := public.set_destination(v_room, 48.2100, 16.3700, 'Meet v2', null);
  if not (v->>'ok')::boolean then raise exception 'destination upsert failed: %', v; end if;

  -- Bob records his recovery snapshot and reads the room state
  perform set_config('request.jwt.claims', bob, true);
  v := public.update_last_seen(v_room, 48.19, 16.36, 90, 3.2);
  if not (v->>'ok')::boolean then raise exception 'update_last_seen failed: %', v; end if;

  v := public.get_room_snapshot(v_room);
  if not (v->>'ok')::boolean then raise exception 'snapshot failed: %', v; end if;
  if jsonb_array_length(v->'members') <> 3 then
    raise exception 'expected 3 members in snapshot, got %', v->'members';
  end if;
  if (v->'destinations'->0->>'label') <> 'Meet v2' then
    raise exception 'destination not upserted: %', v->'destinations';
  end if;

  -- arrival is idempotent: first call sets, second reports already
  v := public.mark_arrived(v_room);
  if v->'member'->>'arrived_at' is null then raise exception 'mark_arrived failed: %', v; end if;
  v := public.mark_arrived(v_room);
  if (v->>'already') is distinct from 'true' then raise exception 'mark_arrived not idempotent: %', v; end if;

  -- SOS is server-attested: set_sos stamps the caller's own row, the
  -- snapshot carries it (late joiners see it), and clearing nulls it
  v := public.set_sos(v_room, true);
  if v->'member'->>'sos_at' is null then raise exception 'set_sos raise failed: %', v; end if;
  v := public.get_room_snapshot(v_room);
  if not exists (
    select 1 from jsonb_array_elements(v->'members') m
    where m->>'user_id' = '22222222-2222-2222-2222-222222222222' and m->>'sos_at' is not null
  ) then
    raise exception 'snapshot missing sos_at: %', v->'members';
  end if;
  v := public.set_sos(v_room, false);
  if not (v->>'ok')::boolean or v->'member'->>'sos_at' is not null then
    raise exception 'set_sos clear failed: %', v;
  end if;

  -- spectators can't raise SOS
  perform set_config('request.jwt.claims', carol, true);
  v := public.set_sos(v_room, true);
  if v->>'error' is distinct from 'not_member' then raise exception 'spectator raised SOS: %', v; end if;
  perform set_config('request.jwt.claims', bob, true);

  -- pause sharing
  v := public.set_sharing(v_room, false);
  if not (v->>'ok')::boolean then raise exception 'set_sharing failed: %', v; end if;

  -- host kicks Carol; Carol can't come back
  perform set_config('request.jwt.claims', alice, true);
  v := public.kick_member(v_room, '33333333-3333-3333-3333-333333333333');
  if not (v->>'ok')::boolean then raise exception 'kick failed: %', v; end if;
  perform set_config('request.jwt.claims', carol, true);
  v := public.join_room(v_code, 'Carol', 'spectator');
  if v->>'error' is distinct from 'kicked' then raise exception 'expected kicked, got %', v; end if;

  -- locking blocks new joiners with a typed error
  perform set_config('request.jwt.claims', alice, true);
  v := public.lock_room(v_room, true);
  if not (v->>'ok')::boolean then raise exception 'lock failed: %', v; end if;
  perform set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
  v := public.join_room(v_code, 'Dave', 'spectator');
  if v->>'error' is distinct from 'room_locked' then raise exception 'expected room_locked, got %', v; end if;

  -- a prior member can leave and rejoin through a lock (disconnect recovery)
  perform set_config('request.jwt.claims', bob, true);
  v := public.leave_room(v_room);
  if not (v->>'ok')::boolean then raise exception 'bob leave failed: %', v; end if;
  v := public.join_room(v_code, 'Bob', 'traveler');
  if not (v->>'ok')::boolean then raise exception 'locked rejoin-from-left failed: %', v; end if;

  -- set_leader checks host first: a non-host learns not_host, not membership
  v := public.set_leader(v_room, '00000000-0000-0000-0000-000000000000');
  if v->>'error' is distinct from 'not_host' then raise exception 'expected not_host from set_leader, got %', v; end if;

  -- out-of-range coordinates are rejected with a typed error
  perform set_config('request.jwt.claims', alice, true);
  v := public.set_destination(v_room, 100, 200, 'Nowhere', null);
  if v->>'error' is distinct from 'bad_destination' then raise exception 'expected bad_destination, got %', v; end if;

  -- past / immortal expiries are rejected (NULL still clears — see settings)
  v := public.set_expiry(v_room, now() - interval '1 hour');
  if v->>'error' is distinct from 'bad_expiry' then raise exception 'expected bad_expiry (past), got %', v; end if;
  v := public.set_expiry(v_room, now() + interval '60 days');
  if v->>'error' is distinct from 'bad_expiry' then raise exception 'expected bad_expiry (cap), got %', v; end if;

  -- blank room names are rejected with a typed error
  v := public.create_room('', 'Alice', 'solo');
  if v->>'error' is distinct from 'bad_name' then raise exception 'expected bad_name, got %', v; end if;

  -- mode switch by host
  perform set_config('request.jwt.claims', alice, true);
  v := public.set_mode(v_room, 'leader', '{"separation_alert_m": 400}'::jsonb);
  if not (v->>'ok')::boolean then raise exception 'set_mode failed: %', v; end if;
  if (v->'room'->>'leader_id') is null then raise exception 'leader not defaulted: %', v; end if;

  -- end the room; the code is then unknown to joiners
  v := public.end_room(v_room);
  if not (v->>'ok')::boolean then raise exception 'end_room failed: %', v; end if;
  v := public.join_room(v_code, 'Dave', 'traveler');
  if v->>'error' is distinct from 'bad_code' then raise exception 'expected bad_code after end, got %', v; end if;

  -- update_last_seen reports room_ended after closure so the background task
  -- can self-terminate (migration 0006).
  perform set_config('request.jwt.claims', alice, true);
  v := public.update_last_seen(v_room, 48.2, 16.37, null, null);
  if v->>'error' is distinct from 'room_ended' then
    raise exception 'expected room_ended from update_last_seen after end, got %', v;
  end if;

  -- host abandonment auto-promotes the oldest traveler (migration 0007)
  perform set_config('request.jwt.claims', alice, true);
  v := public.create_room('Transfer trip', 'Alice', 'converge', 10);
  if not (v->>'ok')::boolean then raise exception 'transfer room create failed: %', v; end if;
  v_code2 := v->'room'->>'code';
  v_room2 := (v->'room'->>'id')::uuid;
  perform set_config('request.jwt.claims', bob, true);
  v := public.join_room(v_code2, 'Bob', 'traveler');
  if not (v->>'ok')::boolean then raise exception 'transfer room join failed: %', v; end if;
  perform set_config('request.jwt.claims', alice, true);
  v := public.leave_room(v_room2);
  if not (v->>'ok')::boolean then raise exception 'host leave failed: %', v; end if;
  perform set_config('request.jwt.claims', bob, true);
  v := public.lock_room(v_room2, true);
  if not (v->>'ok')::boolean then raise exception 'promoted host cannot manage room: %', v; end if;

  -- expired-but-unswept rooms report room_ended on the HTTPS lane too
  update rooms set expires_at = now() - interval '1 minute' where id = v_room2;
  v := public.update_last_seen(v_room2, 48.2, 16.37, null, null);
  if v->>'error' is distinct from 'room_ended' then
    raise exception 'expected room_ended for expired room, got %', v;
  end if;

  -- stop_on_arrival: the host's own fix inside the radius ends the room;
  -- a fix while driving past (speed > 4 m/s) or farther away doesn't
  perform set_config('request.jwt.claims', alice, true);
  v := public.create_room(p_name => 'Home run', p_display_name => 'Alice', p_mode => 'solo',
    p_settings => '{"stop_on_arrival": true, "arrival_radius_m": 100}'::jsonb);
  if not (v->>'ok')::boolean then raise exception 'stop room create failed: %', v; end if;
  v_room3 := (v->'room'->>'id')::uuid;
  v_member3 := (v->'member'->>'id')::uuid;
  v := public.set_destination(v_room3, 19.0760, 72.8777, 'Home', v_member3);
  if not (v->>'ok')::boolean then raise exception 'stop room dest failed: %', v; end if;
  v := public.update_last_seen(v_room3, 19.0900, 72.8777, null, null);
  if not (v->>'ok')::boolean then raise exception 'far fix failed: %', v; end if;
  v := public.update_last_seen(v_room3, 19.0765, 72.8777, null, 15);
  if (select status from rooms where id = v_room3) <> 'active' then
    raise exception 'stop room ended while driving past';
  end if;
  v := public.update_last_seen(v_room3, 19.0765, 72.8777, null, 1);
  if (select status from rooms where id = v_room3) <> 'ended' then
    raise exception 'stop room did not end on arrival';
  end if;
  if (select arrived_at from room_members where id = v_member3) is null then
    raise exception 'stop room host not marked arrived';
  end if;

  -- Buds and invites: add only someone you've shared a room with, invite
  -- only your buds, never someone already in the room; invites show up for
  -- the invitee until dismissed; delete_my_data forgets both ways.
  perform set_config('request.jwt.claims', alice, true);
  v := public.create_room(p_name => 'Bud test', p_display_name => 'Alice', p_mode => 'converge');
  v_room4 := (v->'room'->>'id')::uuid;
  perform set_config('request.jwt.claims', bob, true);
  v := public.join_room((select code from rooms where id = v_room4), 'Bob');
  if not (v->>'ok')::boolean then raise exception 'bud room join failed: %', v; end if;

  perform set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
  v := public.add_bud('11111111-1111-1111-1111-111111111111');
  if v->>'error' <> 'no_shared_room' then raise exception 'stranger added a bud: %', v; end if;

  perform set_config('request.jwt.claims', alice, true);
  v := public.add_bud('11111111-1111-1111-1111-111111111111');
  if v->>'error' <> 'forbidden' then raise exception 'self add allowed: %', v; end if;
  v := public.invite_bud(v_room4, '22222222-2222-2222-2222-222222222222');
  if v->>'error' <> 'not_bud' then raise exception 'invited a non-bud: %', v; end if;
  v := public.add_bud('22222222-2222-2222-2222-222222222222');
  if not (v->>'ok')::boolean or v->'bud'->>'name' <> 'Bob' then raise exception 'add_bud failed: %', v; end if;
  if jsonb_array_length(public.list_buds()->'buds') <> 1 then raise exception 'list_buds wrong'; end if;
  v := public.invite_bud(v_room4, '22222222-2222-2222-2222-222222222222');
  if v->>'error' <> 'already_member' then raise exception 'invited a member: %', v; end if;

  perform set_config('request.jwt.claims', bob, true);
  perform public.leave_room(v_room4);
  perform set_config('request.jwt.claims', alice, true);
  v := public.invite_bud(v_room4, '22222222-2222-2222-2222-222222222222');
  if not (v->>'ok')::boolean then raise exception 'invite_bud failed: %', v; end if;

  perform set_config('request.jwt.claims', bob, true);
  v := public.my_invites();
  if jsonb_array_length(v->'invites') <> 1 or v->'invites'->0->>'from_name' <> 'Alice' then
    raise exception 'my_invites wrong: %', v;
  end if;
  v_invite := (v->'invites'->0->>'id')::uuid;
  perform set_config('request.jwt.claims', carol, true);
  perform public.dismiss_invite(v_invite); -- not carol's: no effect
  perform set_config('request.jwt.claims', bob, true);
  if jsonb_array_length(public.my_invites()->'invites') <> 1 then raise exception 'someone else dismissed it'; end if;
  perform public.dismiss_invite(v_invite);
  if jsonb_array_length(public.my_invites()->'invites') <> 0 then raise exception 'dismiss failed'; end if;

  perform public.delete_my_data();
  if exists (select 1 from buds where bud_id = '22222222-2222-2222-2222-222222222222')
     or exists (select 1 from room_invites where to_id = '22222222-2222-2222-2222-222222222222') then
    raise exception 'delete_my_data left buds or invites';
  end if;

  -- Join from a browser (0024): on for new trips, counts as a traveler, may
  -- share, never becomes host or leader, and leaves when it's turned off.
  perform set_config('request.jwt.claims', alice, true);
  v := public.create_room('Browser trip', 'Alice', 'converge', 3);
  v_room := (v->'room'->>'id')::uuid;
  v_code := v->'room'->>'code';
  if (v->'room'->'settings'->>'web_join') is distinct from 'true' then raise exception 'web_join not on: %', v; end if;
  v := public.set_mode(v_room, 'converge', '{"web_view": true}'::jsonb);

  -- Watching first, then sharing: the same person, now a traveler.
  perform set_config('request.jwt.claims', bob, true);
  v := public.join_room(v_code, 'Bob', 'viewer');
  if v->'member'->>'role' <> 'viewer' then raise exception 'viewer join failed: %', v; end if;
  v := public.join_room(v_code, 'Bob', 'web_traveler');
  if v->'member'->>'role' <> 'traveler' or v->'member'->>'via_web' <> 'true' then
    raise exception 'browser join wrong: %', v;
  end if;
  v := public.update_last_seen(v_room, 19.07, 72.87, null, null);
  if not (v->>'ok')::boolean then raise exception 'browser guest cannot share: %', v; end if;
  if not public.is_room_topic_sender('room:' || v_room) then raise exception 'browser guest cannot send'; end if;

  -- Carol joined later, in the app: she takes over, not Bob's browser tab.
  perform set_config('request.jwt.claims', carol, true);
  v := public.join_room(v_code, 'Carol');
  if v->'member'->>'via_web' <> 'false' then raise exception 'app join marked as browser: %', v; end if;
  perform set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);
  v := public.join_room(v_code, 'Dan', 'web_traveler');
  if v->>'error' is distinct from 'room_full' then raise exception 'browser guest over the limit: %', v; end if;
  perform set_config('request.jwt.claims', alice, true);
  v := public.set_leader(v_room, '22222222-2222-2222-2222-222222222222');
  if v->>'error' is distinct from 'not_member' then raise exception 'browser guest made leader: %', v; end if;
  perform public.leave_room(v_room);
  if (select host_id from rooms where id = v_room) <> '33333333-3333-3333-3333-333333333333' then
    raise exception 'host did not go to the app user';
  end if;

  -- Closed the page an hour ago (0026): where Bob was is forgotten, Bob isn't.
  -- Ten minutes ago, or in the app, it stays.
  update room_members set last_seen_at = now() - interval '10 minutes' where room_id = v_room and display_name = 'Bob';
  perform set_config('request.jwt.claims', carol, true);
  perform public.update_last_seen(v_room, 19.08, 72.88, null, null);
  update room_members set last_seen_at = now() - interval '3 hours' where room_id = v_room and display_name = 'Carol';
  perform public.clear_stale_positions();
  if (select last_lat from room_members where room_id = v_room and display_name = 'Bob') is null then
    raise exception 'browser guest forgotten too soon';
  end if;
  update room_members set last_seen_at = now() - interval '61 minutes' where room_id = v_room and display_name = 'Bob';
  perform public.clear_stale_positions();
  if (select last_lat from room_members where room_id = v_room and display_name = 'Bob') is not null then
    raise exception 'silent browser guest still has a position';
  end if;
  if (select last_lat from room_members where room_id = v_room and display_name = 'Carol') is null then
    raise exception 'app user forgotten like a browser guest';
  end if;
  if (select left_at from room_members where room_id = v_room and display_name = 'Bob') is not null then
    raise exception 'silent browser guest dropped from the trip';
  end if;

  -- Another setting changing leaves Bob in; turning this off doesn't.
  perform set_config('request.jwt.claims', carol, true);
  perform public.set_mode(v_room, 'converge', '{"web_view": false}'::jsonb);
  if (select left_at from room_members where room_id = v_room and display_name = 'Bob') is not null then
    raise exception 'browser guest dropped by another setting';
  end if;
  perform public.set_mode(v_room, 'converge', '{"web_join": false}'::jsonb);
  if (select left_at from room_members where room_id = v_room and display_name = 'Bob') is null then
    raise exception 'browser guest still in after web_join off';
  end if;
  if (select left_at from room_members where room_id = v_room and display_name = 'Carol') is not null then
    raise exception 'app user dropped by web_join off';
  end if;
  perform set_config('request.jwt.claims', bob, true);
  v := public.join_room(v_code, 'Bob', 'web_traveler');
  if v->>'error' is distinct from 'web_join_off' then raise exception 'joined with web_join off: %', v; end if;

  -- Faces (0025): people you've travelled with see yours, strangers don't.
  perform set_config('request.jwt.claims', alice, true);
  v := public.save_face('photo', '/9j/' || repeat('Ab1+', 100));
  if not (v->>'ok')::boolean then raise exception 'save_face failed: %', v; end if;
  if (public.save_face('photo', repeat('x', 200))->>'error') is distinct from 'invalid'
     or (public.save_face('photo')->>'error') is distinct from 'invalid'
     or (public.save_face('3', '/9j/' || repeat('Ab1+', 100))->>'error') is distinct from 'invalid' then
    raise exception 'bad face saved';
  end if;
  perform set_config('request.jwt.claims', carol, true);
  v := public.get_faces('{"11111111-1111-1111-1111-111111111111": 0}'::jsonb);
  if v->'faces'->0->>'face' is distinct from 'photo' or length(v->'faces'->0->>'photo') <> 404 then
    raise exception 'face not shared: %', v;
  end if;
  v := public.get_faces(jsonb_build_object('11111111-1111-1111-1111-111111111111', (v->'faces'->0->>'v')::bigint));
  if jsonb_array_length(v->'faces') <> 0 then raise exception 'unchanged face sent again: %', v; end if;
  perform set_config('request.jwt.claims', '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}', true);
  v := public.get_faces('{"11111111-1111-1111-1111-111111111111": 0, "not-an-id": 0}'::jsonb);
  if jsonb_array_length(v->'faces') <> 0 then raise exception 'stranger got a face: %', v; end if;
  perform set_config('request.jwt.claims', alice, true);
  perform public.save_face('auto');
  perform set_config('request.jwt.claims', carol, true);
  v := public.get_faces('{"11111111-1111-1111-1111-111111111111": 5}'::jsonb);
  if v->'faces'->0->>'v' is distinct from '0' then raise exception 'removed face kept: %', v; end if;

  raise notice 'SMOKE OK — all RPC paths behaved';
end
$smoke$;

rollback;
