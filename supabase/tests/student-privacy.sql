do $$
declare f fixture%rowtype; a_pos uuid; b_pos uuid; data jsonb;
begin
  select * into strict f from fixture;
  data := public.student_class_assignments(f.a);
  assert jsonb_array_length(data)=1 and data->0->>'id'=f.lesson::text;
  assert data#>>'{0,questions,0,prompt}'='Pick A' and not (data#>'{0,questions,0}' ? 'correct');
  begin
    perform public.submit_class_lesson(f.a,f.draft,1,'[0]');
    raise exception 'Draft submitted';
  exception when sqlstate 'P0403' then null;
  end;
  begin
    perform public.submit_class_lesson(f.outsider,f.lesson,1,'[0]');
    raise exception 'Non-member submitted lesson';
  exception when sqlstate 'P0403' then null;
  end;
  perform public.submit_class_lesson(f.a,f.lesson,1,'[1]');
  perform public.submit_class_lesson(f.a,f.lesson,1,null);
  begin
    perform public.submit_class_lesson(f.a,f.lesson,1,'[0]');
    raise exception 'Zero grade overwritten';
  exception when sqlstate 'P0409' then null;
  end;
  assert public.student_class_assignments(f.a)#>>'{0,score}'='0';
  assert public.student_class_assignments(f.b)#>'{0,score}'='null'::jsonb;
  perform public.submit_class_lesson(f.b,f.lesson,1,'[0]');
  assert public.student_class_assignments(f.b)#>>'{0,score}'='1';
  a_pos := (public.class_practice_order(f.a,f.room,'buy',null,'BTC',1,gen_random_uuid())#>>'{positions,0,id}')::uuid;
  b_pos := (public.class_practice_order(f.b,f.room,'sell',null,'BTC',1,gen_random_uuid())#>>'{positions,0,id}')::uuid;
  perform public.save_class_note(f.teacher,f.room,a_pos,'Only A');
  perform public.save_class_note(f.teacher,f.room,b_pos,'Only B');
  data := public.class_practice_state(f.b,f.room,0);
  assert data->>'count'='1' and data#>>'{positions,0,note}'='Only B' and data::text not like '%Only A%';
  data := public.class_practice_state(f.a,f.room,0);
  assert data->>'count'='1' and data#>>'{positions,0,note}'='Only A' and data::text not like '%Only B%';
  begin
    perform public.class_practice_order(f.b,f.room,'close',a_pos,null,null,null);
    raise exception 'Closed peer position';
  exception when sqlstate 'P0403' then null;
  end;
  assert (select closed_at is null from public.class_positions where id=a_pos);
end $$;
