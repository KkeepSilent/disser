do $$
declare f fixture%rowtype; code text;
begin
  select * into strict f from fixture;
  assert public.organization_seats_used(f.org)=2;
  assert public.organization_seats_used(f.other_org)=0;
  select invite_code into strict code from public.teaching_classes where id=f.room;
  perform public.join_teaching_class(f.a,code);
  begin
    perform public.join_teaching_class(f.outsider,code);
    raise exception 'Seat limit ignored';
  exception when sqlstate 'P0409' then null;
  end;
  assert public.student_class_assignments(f.outsider)='[]'::jsonb;
  assert public.class_progress_summary(f.outsider)='[]'::jsonb;
  begin
    perform public.class_practice_state(f.a,f.other_room,0);
    raise exception 'Read outside membership';
  exception when sqlstate 'P0403' then null;
  end;
  begin
    perform public.class_practice_order(f.a,f.other_room,'buy',null,'BTC',1,gen_random_uuid());
    raise exception 'Order outside membership';
  exception when sqlstate 'P0403' then null;
  end;
  assert not exists (select from public.class_wallets where class_id=f.other_room);
  perform public.join_teaching_class(f.a,(select invite_code from public.teaching_classes where id=f.other_room));
  assert public.organization_seats_used(f.other_org)=1;
  assert jsonb_array_length(public.class_progress_summary(f.a))=2;
  delete from public.class_members where class_id=f.room and student_id=f.a;
  assert public.student_class_assignments(f.a)='[]'::jsonb;
  assert public.class_progress_summary(f.a)->0->>'id'=f.other_room::text;
  begin
    perform public.class_practice_state(f.a,f.room,0);
    raise exception 'Removed student retained access';
  exception when sqlstate 'P0403' then null;
  end;
end $$;
