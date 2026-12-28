do $$
declare f fixture%rowtype; actor text; target uuid; event_id uuid; details jsonb;
begin
  select * into strict f from fixture;
  insert into public.staff_accounts(username,role,password_hash)
    select 'staff_' || label, role_name, 'scrypt:' || repeat('0',32) || ':' || repeat('0',128)
    from (values ('admin','admin'),('mod','moderator'),('org','organizer'),
                 ('other','organizer'),('support','support')) as roles(label,role_name);
  insert into public.staff_sessions(token_hash,staff_id,expires_at)
    select repeat(code,64),id,now()+interval '1 hour' from public.staff_accounts
    join (values ('staff_admin','1'),('staff_mod','2'),('staff_org','3'),
                 ('staff_other','4'),('staff_support','5')) as tokens(name,code) on username=name;
  select id into strict target from public.staff_accounts where username='staff_support';
  foreach actor in array array[repeat('2',64),repeat('3',64),repeat('5',64),f.token] loop
    begin
      perform public.manage_staff_account(actor,target,'{"role":"moderator"}');
      raise exception 'Changed staff role without administrative rights';
    exception when sqlstate 'P0403' then null;
    end;
  end loop;
  assert (select role='support' from public.staff_accounts where id=target);
  details := jsonb_build_object('title','Tournament','event_date',(now() at time zone 'UTC')::date + 1);
  foreach actor in array array[repeat('2',64),repeat('5',64),f.token] loop
    begin
      perform public.save_tournament(actor,null,details);
      raise exception 'Unauthorized tournament creation';
    exception when sqlstate 'P0403' then null;
    end;
  end loop;
  event_id := (public.save_tournament(repeat('3',64),null,details)#>>'{tournament,id}')::uuid;
  assert event_id is not null;
  begin
    perform public.save_tournament(repeat('4',64),event_id,details);
    raise exception 'Organizer edited someone else''s tournament';
  exception when sqlstate 'P0403' then null;
  end;
  perform public.save_tournament(repeat('3',64),event_id,details || '{"title":"Owner edit"}'::jsonb);
  assert (select title='Owner edit' from public.tournaments where id=event_id);
  perform public.save_tournament(repeat('1',64),event_id,details || '{"title":"Admin edit"}'::jsonb);
  assert (select title='Admin edit' from public.tournaments where id=event_id);
  perform public.manage_staff_account(repeat('1',64),target,'{"role":"moderator"}');
  assert (select role='moderator' from public.staff_accounts where id=target);
  assert not exists (select from public.staff_sessions where staff_id=target), 'Old staff session retained';
end $$;
