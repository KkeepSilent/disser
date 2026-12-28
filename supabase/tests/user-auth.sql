begin;
set local role service_role;
do $$
declare
  suffix text:=substr(md5(random()::text),1,10);
  name_a text:='auth_a_'||suffix; name_b text:='auth_b_'||suffix;
  hash_a text:=repeat('a',64); hash_b text:=repeat('b',64);
  auth jsonb; state_a jsonb; state_b jsonb; prices jsonb; volumes jsonb;
  user_a uuid; user_b uuid; trade_a uuid; sid_a uuid; expires timestamptz;
begin
  perform public.create_app_user(name_a,'Example-password-2026!',1500,'user');
  perform public.create_app_user(name_b,'Example-password-2026!',2500,'user');
  auth:=public.login_app_session(name_a,'wrong',hash_a,suffix);
  if auth->>'status'<>'401' then raise exception 'Incorrect password accepted'; end if;
  auth:=public.login_app_session(name_a,'',hash_a,suffix);
  if auth->>'status'<>'400' then raise exception 'Empty password accepted'; end if;
  auth:=public.login_app_session(name_a,'Example-password-2026!',hash_a,suffix);
  user_a:=(auth#>>'{user,id}')::uuid;
  if user_a is null then raise exception 'Valid login failed'; end if;
  auth:=public.login_app_session(name_b,'Example-password-2026!',hash_b,suffix);
  user_b:=(auth#>>'{user,id}')::uuid;
  select expires_at into expires from public.app_sessions where token_hash=hash_a;
  if expires<now()+interval '6 days 23 hours' then raise exception 'Session TTL too short'; end if;
  update public.app_sessions set expires_at=now()-interval '1 minute' where token_hash=hash_a;
  if public.get_app_session(hash_a) is not null then raise exception 'Expired session accepted'; end if;
  -- The public RPC returns a structured rejection instead of propagating the inner exception.
  state_a:=public.get_authenticated_live_state(hash_a,'uptrend-basics');
  assert state_a @> '{"api_status":401,"api_code":"P0401"}'::jsonb
    and state_a ? 'api_error' and not state_a ?| array['session_id','balance','trades'], 'Expired market session accepted';
  assert not exists (select from public.simulation_sessions where user_id=user_a);
  update public.app_sessions set expires_at=now()+interval '2 days' where token_hash=hash_a;
  select jsonb_agg(100 order by k),jsonb_agg(10 order by k) into prices,volumes from generate_series(0,1799) k;
  state_a:=public.get_authenticated_live_state(hash_a,'uptrend-basics',prices,volumes);
  sid_a:=(state_a->>'session_id')::uuid;
  if state_a->>'session_renewed'<>'true' then raise exception 'Sliding renewal missing'; end if;
  if not exists(select 1 from public.simulation_sessions where id=sid_a and user_id=user_a) then raise exception 'Incorrect account selected'; end if;
  if (state_a->>'balance')::numeric<>1500 then raise exception 'User balance was replaced with demo balance'; end if;
  state_a:=public.get_authenticated_live_state(hash_a,'uptrend-basics',p_action=>'buy',p_session_id=>sid_a,p_asset=>'BTC',p_quantity=>1,p_expected_price=>100);
  trade_a:=(state_a#>>'{trade,id}')::uuid;
  assert (state_a->>'balance')::numeric=1500-
    (select round(entry_price*quantity,2)+fee_entry from public.trades where id=trade_a and user_id=user_a),
    'Buy balance incorrect';
  if state_a->>'session_renewed'<>'false' then raise exception 'Session renews on every tick'; end if;
  state_b:=public.get_authenticated_live_state(hash_b,'uptrend-basics',prices,volumes);
  if (state_b->>'balance')::numeric<>2500 or jsonb_array_length(state_b->'trades')<>0 then raise exception 'Accounts share balance or trades'; end if;
  state_b:=public.get_authenticated_live_state(hash_b,'uptrend-basics',p_action=>'close',
    p_session_id=>(state_b->>'session_id')::uuid,p_trade_id=>trade_a);
  assert state_b @> '{"api_status":400,"api_code":"P0001"}'::jsonb and state_b ? 'api_error'
    and not state_b ? 'trade', 'Another account closed trade';
  if not exists(select 1 from public.trades where id=trade_a and user_id=user_a and status='open') then raise exception 'Foreign trade changed'; end if;
  perform public.logout_app_sessions(hash_a,null);
  if public.get_app_session(hash_a) is not null then raise exception 'Logout did not revoke session'; end if;
  if public.get_app_session(hash_b) is null then raise exception 'Logout revoked another account'; end if;
  if has_function_privilege('anon','public.get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid,text)','execute') then raise exception 'Anonymous authenticated RPC access'; end if;
end $$;
rollback;
select 'login, password, TTL, renewal, expiry, user isolation, foreign trade protection, logout and RPC permissions passed' as checks;
