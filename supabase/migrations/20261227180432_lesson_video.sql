-- Private bucket: do not grant any anon/authenticated object policy.
-- App sessions are verified by Next.js before server-only signed URLs are minted.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lesson-videos', 'lesson-videos', false, 52428800, array['video/mp4', 'video/webm']);

alter table public.course_lessons
  add column video jsonb,
  add constraint course_lessons_video_check check (
    video is null or (
      jsonb_typeof(video) = 'object'
      and video->>'aspect' in ('16:9','9:16')
      and (
        (video->>'kind' = 'youtube' and video->>'id' ~ '^[A-Za-z0-9_-]{11}$')
        or (video->>'kind' = 'file' and video->>'path' ~ (
          '^course/' || id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](mp4|webm)$'
        ))
      )
    ) is true
  );

alter table public.class_lessons
  add column video jsonb,
  add constraint class_lessons_video_check check (
    video is null or (
      jsonb_typeof(video) = 'object'
      and video->>'aspect' in ('16:9','9:16')
      and (
        (video->>'kind' = 'youtube' and video->>'id' ~ '^[A-Za-z0-9_-]{11}$')
        or (video->>'kind' = 'file' and video->>'path' ~ (
          '^class/' || id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](mp4|webm)$'
        ))
      )
    ) is true
  );

create or replace function public.student_class_assignments(p_student uuid) returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'material',l.material,'class_name',c.name,'version',l.version,'video',l.video,
    'questions',(select jsonb_agg(q-'correct' order by n) from jsonb_array_elements(l.questions) with ordinality as items(q,n)),
    'score',p.score,'total',p.total) order by c.name,l.created_at),'[]')
  from public.class_members m join public.teaching_classes c on c.id=m.class_id
  join public.class_lessons l on l.class_id=c.id and l.published
  left join public.class_progress p on p.lesson_id=l.id and p.version=l.version and p.student_id=p_student where m.student_id=p_student
$$;

create function public.save_class_lesson_with_video(p_teacher uuid,p_class uuid,p_id uuid,p_version integer,p_title text,p_material text,p_questions jsonb,p_published boolean,p_video jsonb)
returns void language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.teaching_classes where id=p_class and teacher_id=p_teacher) then raise exception 'Нет доступа к классу.' using errcode='P0403'; end if;
  if p_id is null then
    insert into public.class_lessons(class_id,title,material,questions,published,video) values(p_class,p_title,p_material,p_questions,p_published,p_video);
  else
    update public.class_lessons set title=p_title,material=p_material,questions=p_questions,published=p_published,video=p_video,
      version=version+case when (title,material,questions,video) is distinct from (p_title,p_material,p_questions,p_video) then 1 else 0 end
      where id=p_id and class_id=p_class and version=p_version;
    if not found then raise exception 'Урок недоступен или обновлён.' using errcode='P0409'; end if;
  end if;
end $$;

revoke all on function public.save_class_lesson_with_video(uuid,uuid,uuid,integer,text,text,jsonb,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.save_class_lesson_with_video(uuid,uuid,uuid,integer,text,text,jsonb,boolean,jsonb) to service_role;
