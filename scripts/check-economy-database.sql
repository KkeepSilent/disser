begin;
set local role service_role;
do $$
declare uid uuid; other uuid; token text:=encode(extensions.gen_random_bytes(32),'hex'); other_token text:=encode(extensions.gen_random_bytes(32),'hex'); k uuid:=gen_random_uuid(); cash numeric; value jsonb; balance_before numeric; old_quote public.asset_quotes%rowtype; expected numeric; earned numeric; event_id uuid; staff_id uuid; staff_token text:=encode(extensions.gen_random_bytes(32),'hex');
begin
 uid:=(public.create_app_user('qa_econ_'||substr(token,1,12),'Qa-test-pass-193!',1000,'user')->>'id')::uuid;
 other:=(public.create_app_user('qa_econ_'||substr(other_token,1,12),'Qa-test-pass-193!',1000,'user')->>'id')::uuid;
 insert into public.app_sessions(user_id,token_hash,expires_at) values(uid,token,now()+interval '1 hour'),(other,other_token,now()+interval '1 hour');
 insert into public.asset_quotes(symbol,price_usd,quoted_at,provider) values('BTC',100,now(),'CoinGecko') on conflict(symbol) do update set price_usd=100,quoted_at=now();
 value:=public.storage_order(token,'BTC','buy',2,k);
 if (value->>'balance')::numeric<>800 then raise exception 'buy balance'; end if;
 perform public.storage_order(token,'BTC','buy',2,k);
 if (select balance from public.app_users where id=uid)<>800 then raise exception 'duplicate debit'; end if;
 begin perform public.storage_order(token,'BTC','buy',3,k); raise exception 'conflicting key accepted'; exception when sqlstate 'P0409' then null; end;
 begin perform public.storage_order(token,'BTC','buy',-2,gen_random_uuid()); raise exception 'negative quantity accepted'; exception when sqlstate '22023' then null; end;
 begin perform public.storage_order(token,'BTC','buy','NaN'::numeric,gen_random_uuid()); raise exception 'NaN accepted'; exception when sqlstate '22023' then null; end;
 begin perform public.storage_order(token,'BTC','buy',20,gen_random_uuid()); raise exception 'insufficient funds accepted'; exception when sqlstate 'P0409' then null; end;
 begin perform public.storage_order(other_token,'BTC','sell',1,gen_random_uuid()); raise exception 'other user holding spent'; exception when sqlstate 'P0409' then null; end;
 perform public.storage_order(token,'BTC','sell',0.5,gen_random_uuid());
 if (select balance from public.app_users where id=uid)<>850 then raise exception 'sell balance'; end if;
 -- Use a different symbol because late updates to the existing BTC mark are ignored.
 insert into public.asset_quotes(symbol,price_usd,quoted_at,provider) values('ETH',100,now()-interval '7 minutes','CoinGecko');
 begin perform public.storage_order(token,'ETH','buy',1,gen_random_uuid()); raise exception 'stale quote accepted'; exception when sqlstate 'P0409' then null; end;
 perform public.storage_order(token,'BTC','stake',1,gen_random_uuid());
 update public.user_asset_balances set accrued_at=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'-interval '12 hours' where user_id=uid and symbol='BTC';
 perform public.accrue_storage_earn(uid,'BTC',date_trunc('day',now() at time zone 'UTC') at time zone 'UTC');
 expected:=trunc(1*0.1/100*43200/31536000,18);
 select available into earned from public.user_asset_balances where user_id=uid and symbol='BTC';
 if earned<>0.5+expected then raise exception 'APR expected %, got %',0.5+expected,earned; end if;
 perform public.accrue_storage_earn(uid,'BTC',date_trunc('day',now() at time zone 'UTC') at time zone 'UTC');
 if (select available from public.user_asset_balances where user_id=uid and symbol='BTC')<>earned then raise exception 'duplicate Earn payout'; end if;
 perform public.storage_order(token,'BTC','unstake',0.5,gen_random_uuid());
 if (select staked from public.user_asset_balances where user_id=uid and symbol='BTC')<>0.5 then raise exception 'unstake failed'; end if;
 if (public.account_notifications(other_token)->>'unread')::integer<>1 then raise exception 'unexpected initial notifications'; end if;
 if not exists(select 1 from public.user_notifications where user_id=uid and kind='earn') then raise exception 'Earn notification absent'; end if;
 perform public.account_notifications(token,true);
 if (public.account_notifications(token)->>'unread')::integer<>0 then raise exception 'mark read failed'; end if;
 -- Only the owner can publish this synthetic policy version.
 reset role;
 insert into public.policy_versions(version,title) values('qa-'||token,'QA');
 set local role service_role;
 assert current_user='service_role';
 if not exists(select 1 from public.user_notifications where user_id=uid and kind='policy') then raise exception 'policy notification absent'; end if;
 -- A configured place is paid once, under a locked event and account. Use a past date inside this rolled-back fixture only.
 insert into public.staff_accounts(username,password_hash,role) values('qa_org_'||substr(token,1,12),'scrypt:'||repeat('0',32)||':'||repeat('0',128),'organizer') returning id into staff_id;
 insert into public.staff_sessions(staff_id,token_hash,expires_at) values(staff_id,staff_token,now()+interval '1 hour');
 value:=public.save_tournament(staff_token,null,jsonb_build_object('title','QA reward tournament','event_date',(now() at time zone 'UTC')::date+1,'description','QA','prize_type','virtual','prize_pool',75,'prizes',jsonb_build_array(50,25),'participant_limit',1));
 event_id:=(value->'tournament'->>'id')::uuid;
 perform public.register_for_tournament(token,event_id);
 begin perform public.register_for_tournament(other_token,event_id); raise exception 'capacity exceeded'; exception when sqlstate 'P0409' then null; end;
 update public.tournaments set event_date=(now() at time zone 'UTC')::date-1 where id=event_id;
 select balance into balance_before from public.app_users where id=uid;
 perform public.settle_tournament(event_id); perform public.settle_tournament(event_id);
 if (select balance from public.app_users where id=uid)<>balance_before+50 then raise exception 'prize not exactly once'; end if;
 if (select count(*) from public.tournament_results where tournament_id=event_id)<>1 then raise exception 'results repeated'; end if;
 begin perform public.save_tournament(staff_token,event_id,'{}',true); raise exception 'settled event deleted'; exception when sqlstate 'P0409' then null; end;
 -- Legacy password change is persisted, validates current password, revokes all app sessions.
 begin perform public.change_legacy_password(other_token,'wrong','New-password-123!'); raise exception 'wrong current accepted'; exception when sqlstate 'P0403' then null; end;
 perform public.change_legacy_password(other_token,'Qa-test-pass-193!','New-password-123!');
 if public.get_app_session(other_token,false) is not null then raise exception 'old session active'; end if;
 if not exists(select 1 from public.app_users where id=other and password_hash=extensions.crypt('New-password-123!',password_hash)) then raise exception 'password not saved'; end if;
 if has_function_privilege('anon','public.storage_order(text,text,text,numeric,uuid)','execute') or has_function_privilege('authenticated','public.settle_daily_economy()','execute') then raise exception 'public RPC permission'; end if;
end $$;
rollback;
