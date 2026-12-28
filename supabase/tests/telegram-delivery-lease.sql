-- Disposable local/staging database only; changes roll back.
begin;
do $$ begin
  if has_function_privilege('anon','public.telegram_delivery_live(bigint,timestamptz)','execute') or has_function_privilege('authenticated','public.telegram_delivery_live(bigint,timestamptz)','execute') then
    raise exception 'Telegram lease RPC leaked to public role';
  end if;
end $$;
set local role service_role;
do $$
declare uid uuid; chat bigint:=-floor(random()*1000000000)::bigint-1; job bigint; lease timestamptz; newlease timestamptz;
begin
  uid:=(public.create_app_user('tg_test_'||substr(md5(random()::text),1,10),'Fixture-only-Password!',25000,'user')->>'id')::uuid;
  insert into public.telegram_chats(telegram_id,user_id,message_id,expires_at,alerts) values(chat,uid,1,now()+interval '10 minutes',true);
  insert into public.telegram_delivery(user_id,chat,kind,event,body,next_try) values(uid,chat,'alerts','fixture','Synthetic price event',now()+interval '5 minutes') returning id,next_try into job,lease;
  if not public.telegram_delivery_live(job,lease) then raise exception 'live lease not recognized'; end if;
  newlease:=lease+interval '5 minutes';
  update public.telegram_delivery set next_try=newlease where id=job;
  if public.telegram_delivery_live(job,lease) or not public.telegram_delivery_live(job,newlease) then raise exception 'reclaimed lease recognized incorrectly'; end if;
  update public.telegram_chats set alerts=false where telegram_id=chat;
  if public.telegram_delivery_live(job,newlease) then raise exception 'opt-out ignored'; end if;
end $$;
rollback;
