do $$
declare f fixture%rowtype; pos uuid; report jsonb;
begin
  select * into strict f from fixture;
  report := public.teacher_class_report(f.teacher,f.room);
  assert jsonb_array_length(report->'students')=2;
  assert public.teacher_class_report(f.other_teacher,f.room) is null;
  assert public.teacher_class_report(f.a,f.room) is null;
  assert public.teacher_student_trades(f.teacher,f.room,f.a,0)='[]'::jsonb, 'Personal trade visible';
  begin
    perform public.save_class_note(f.teacher,f.room,f.personal_trade,'personal');
    raise exception 'Annotated personal trade';
  exception when sqlstate 'P0403' then null;
  end;
  begin
    perform public.save_class_lesson(f.other_teacher,f.room,f.lesson,1,'X','Y','[{}]',true);
    raise exception 'Foreign teacher edited lesson';
  exception when sqlstate 'P0403' then null;
  end;
  pos := (public.class_practice_order(f.a,f.room,'buy',null,'BTC',1,gen_random_uuid())
          #>> '{positions,0,id}')::uuid;
  perform public.save_class_note(f.teacher,f.room,pos,'Teacher feedback');
  begin
    perform public.teacher_student_trades(f.other_teacher,f.room,f.a,0);
    raise exception 'Foreign teacher viewed orders';
  exception when sqlstate 'P0403' then null;
  end;
  begin
    perform public.save_class_note(f.other_teacher,f.room,pos,'Wrong teacher');
    raise exception 'Foreign teacher overwrote feedback';
  exception when sqlstate 'P0403' then null;
  end;
  perform public.join_teaching_class(f.a,(select invite_code from public.teaching_classes where id=f.other_room));
  assert public.teacher_student_trades(f.other_teacher,f.other_room,f.a,0)='[]'::jsonb;
  begin
    perform public.save_class_note(f.other_teacher,f.other_room,pos,'Wrong room');
    raise exception 'Feedback crossed classes';
  exception when sqlstate 'P0403' then null;
  end;
  assert public.teacher_student_trades(f.teacher,f.room,f.a,0)#>>'{0,note}'='Teacher feedback';
end $$;
