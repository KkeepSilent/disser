-- Local runner only. Every scenario gets its own transaction and new identities.
create temporary table fixture on commit drop as
select gen_random_uuid() a, gen_random_uuid() b, gen_random_uuid() outsider,
       gen_random_uuid() teacher, gen_random_uuid() other_teacher,
       gen_random_uuid() org, gen_random_uuid() other_org,
       gen_random_uuid() room, gen_random_uuid() other_room,
       gen_random_uuid() lesson, gen_random_uuid() draft,
       gen_random_uuid() personal_trade, repeat('a',64) token;
grant select on fixture to service_role;
do $$
declare f fixture%rowtype;
begin
  select * into strict f from fixture;
  insert into public.app_users(id,username,password_hash,balance) values
    (f.a,'fixture_a','disabled',25000),(f.b,'fixture_b','disabled',25000),
    (f.outsider,'fixture_out','disabled',25000),(f.teacher,'fixture_t','disabled',25000),
    (f.other_teacher,'fixture_t2','disabled',25000);
  insert into public.app_sessions(user_id,token_hash,expires_at) values(f.a,f.token,now()+interval '1 hour');
  insert into public.teaching_organizations values (f.org,'First',2),(f.other_org,'Second',1);
  insert into public.organization_teachers values(f.org,f.teacher),(f.other_org,f.other_teacher);
  insert into public.teaching_classes(id,organization_id,teacher_id,name) values
    (f.room,f.org,f.teacher,'Alpha'),(f.other_room,f.other_org,f.other_teacher,'Beta');
  insert into public.class_members(class_id,student_id) values(f.room,f.a),(f.room,f.b);
  insert into public.class_lessons(id,class_id,title,material,questions,published)
    select id,f.room,title,'Example','[{"prompt":"Pick A","options":["A","B","C","D"],"correct":0}]',published
    from (values (f.lesson,'Published',true),(f.draft,'Draft',false)) as lessons(id,title,published);
  insert into public.trades(id,user_id,asset_symbol,side,entry_price,quantity,status,exit_price)
    values(f.personal_trade,f.a,'BTC','buy',100,1,'closed',100);
  insert into public.asset_quotes(symbol,price_usd,quoted_at,provider) values ('BTC',100,now(),'CoinGecko');
end $$;
