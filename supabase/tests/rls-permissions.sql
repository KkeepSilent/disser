-- Verify effective privileges, including grants inherited from PUBLIC and per-column ACLs.
do $$
declare
  item record;
  client text;
  required text;
  expected text[];
  operation text;
  reviewed integer := 0;
begin
  for item in select oid,relname,relrowsecurity from pg_class
    where relnamespace='public'::regnamespace and relkind in ('r','p','v','m','f')
  loop
    assert item.relrowsecurity, 'RLS missing or unreviewed view: ' || item.relname;
    foreach client in array array['anon','authenticated'] loop
      assert not has_table_privilege(client,item.oid,'select,insert,update,delete,truncate,references,trigger,maintain')
         and not has_any_column_privilege(client,item.oid,'select,insert,update,references'),
         client || ' has privileges on ' || item.relname;
    end loop;
    expected := case
      when item.relname in (
        'scenario_order_requests'
      ) then array[]::text[]
      when item.relname in (
        'class_trade_notes','policy_versions','simulation_sessions','storage_assets',
        'trades'
      ) then array['select']::text[]
      when item.relname in (
        'course_attempts','course_identity_claims','organization_teachers',
        'storage_transactions','teaching_classes','tournament_results',
        'user_achievements','user_daily_rewards'
      ) then array['select','insert']::text[]
      when item.relname in (
        'asset_quotes','class_lessons','class_positions','class_progress',
        'class_wallets','course_lessons','course_progress','course_remediation',
        'earn_accruals','learning_assessments','spot_quote_history',
        'teaching_organizations','telegram_chats','user_asset_balances',
        'user_notifications','user_preferences','user_stats',
        'user_streak'
      ) then array['select','insert','update']::text[]
      when item.relname in (
        'email_signup_tickets','google_signup_requests'
      ) then array['select','delete']::text[]
      when item.relname in (
        'app_users'
      ) then array['select','update','delete']::text[]
      when item.relname in (
        'tournament_registrations'
      ) then array['select','insert','delete']::text[]
      when item.relname in (
        'app_sessions','class_members','contact_messages','request_rate_limits',
        'staff_accounts','staff_login_limits','staff_sessions','telegram_delivery',
        'tournaments'
      ) then array['select','insert','update','delete']::text[]
    end;
    assert expected is not null, 'Unreviewed table ' || item.relname;
    reviewed := reviewed + 1;
    foreach operation in array array['select','insert','update','delete','truncate','references','trigger','maintain'] loop
      assert has_table_privilege('service_role',item.oid,operation) = (operation=any(expected)),
        'Unexpected service_role ' || operation || ' on ' || item.relname;
      if operation in ('select','insert','update','references') then
        assert has_any_column_privilege('service_role',item.oid,operation) = (operation=any(expected)),
          'Unexpected service_role column ' || operation || ' on ' || item.relname;
      end if;
    end loop;
  end loop;
  assert reviewed=45, 'Missing MarketLab table';

  foreach client in array array['anon','authenticated','service_role'] loop
    assert not has_sequence_privilege(client,'public.telegram_delivery_id_seq','select,update')
      and has_sequence_privilege(client,'public.telegram_delivery_id_seq','usage') = (client='service_role'),
      'Unexpected Telegram sequence rights for ' || client;
  end loop;
  foreach required in array array[
    'accept_email_signup()','invalidate_course_practice()','live_tick(public.simulation_sessions,timestamptz)',
    'process_live_session(uuid,uuid,timestamptz)','set_app_user_password(text,text,numeric,text)',
    'telegram_new_tournament()','telegram_reset_link()'
  ] loop
    assert not has_function_privilege('service_role','public.' || required,'execute'),
      'Internal helper exposed to service_role ' || required;
  end loop;
  for item in select oid,oid::regprocedure as signature from pg_proc
    where pronamespace in ('public'::regnamespace,'app_private'::regnamespace)
  loop
    foreach client in array array['anon','authenticated'] loop
      assert not has_function_privilege(client,item.oid,'execute'),
        client || ' has EXECUTE on ' || item.signature;
    end loop;
  end loop;
  foreach required in array array[
    'open_learning_trade(text,text,text,uuid,text,numeric,numeric,numeric,text,uuid,text,uuid)',
    'save_class_lesson_with_video(uuid,uuid,uuid,integer,text,text,jsonb,boolean,jsonb)',
    'get_equity_leaderboard(text,integer)','telegram_delivery_live(bigint,timestamptz)',
    'manage_staff_account(text,uuid,jsonb,boolean)','save_tournament(text,uuid,jsonb,boolean)',
    'organization_seats_used(uuid)','configure_teaching_organization(text,integer,text)',
    'join_teaching_class(uuid,text)','teacher_class_report(uuid,uuid)',
    'teacher_student_trades(uuid,uuid,uuid,integer)','student_class_assignments(uuid)',
    'submit_class_lesson(uuid,uuid,integer,jsonb)','save_class_note(uuid,uuid,uuid,text)',
    'save_class_lesson(uuid,uuid,uuid,integer,text,text,jsonb,boolean)',
    'create_organization_teacher(uuid,text,text)','class_progress_summary(uuid)',
    'class_practice_state(uuid,uuid,integer)','class_practice_order(uuid,uuid,text,uuid,text,numeric,uuid)',
    'storage_order(text,text,text,numeric,uuid)','storage_state(text)',
    'accrue_storage_earn(uuid,text,timestamptz)','practice_short_reserve(uuid)',
    'get_authenticated_live_state(text,text,jsonb,jsonb,text,uuid,integer,text,numeric,numeric,numeric,uuid,text)'
  ] loop
    assert has_function_privilege('service_role','public.' || required,'execute'),
      'Missing service_role EXECUTE on ' || required;
  end loop;
end $$;
