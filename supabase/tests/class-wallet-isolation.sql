do $$
declare f fixture%rowtype; data jsonb; pos uuid; req uuid := gen_random_uuid();
begin
  select * into strict f from fixture;
  perform public.join_teaching_class(f.a,(select invite_code from public.teaching_classes where id=f.other_room));
  perform public.storage_order(f.token,'BTC','buy',1,req);
  data := public.class_practice_order(f.a,f.room,'sell',null,'BTC',2,req);
  pos := (data#>>'{positions,0,id}')::uuid;
  assert (data->>'available')::numeric=24800;
  assert (public.class_practice_state(f.b,f.room,0)->>'available')::numeric=25000;
  assert (public.class_practice_state(f.a,f.other_room,0)->>'available')::numeric=25000;
  perform public.class_practice_order(f.b,f.room,'buy',null,'BTC',1,req);
  perform public.class_practice_order(f.a,f.other_room,'buy',null,'BTC',3,req);
  begin
    perform public.class_practice_order(f.a,f.other_room,'close',pos,null,null,null);
    raise exception 'Closed trade in wrong class';
  exception when sqlstate 'P0403' then null;
  end;
  update public.asset_quotes set price_usd=300 where symbol='BTC';
  data := public.class_practice_order(f.a,f.room,'close',pos,null,null,null);
  assert (data->>'available')::numeric=24800 and (data#>>'{positions,0,realized_pnl}')::numeric=-200;
  assert (public.class_practice_state(f.b,f.room,0)->>'available')::numeric=24900;
  assert (public.class_practice_state(f.a,f.other_room,0)->>'available')::numeric=24700;
  assert (select balance=24900 from public.app_users where id=f.a);
  assert (select balance=25000 from public.app_users where id=f.b);
  assert (select available=1 from public.user_asset_balances where user_id=f.a);
  assert (select count(*)=1 from public.trades where user_id=f.a);
end $$;
