-- Scope the reset to MarketLab. Do not change defaults for unrelated schemas or
-- objects. A GRANT alone would leave earlier grants (including TRUNCATE) in place.
revoke all privileges on table
  public.app_sessions, public.app_users, public.asset_quotes,
  public.class_lessons, public.class_members, public.class_positions,
  public.class_progress, public.class_trade_notes, public.class_wallets,
  public.contact_messages, public.course_attempts, public.course_identity_claims,
  public.course_lessons, public.course_progress, public.course_remediation,
  public.earn_accruals, public.email_signup_tickets, public.google_signup_requests,
  public.learning_assessments, public.organization_teachers, public.policy_versions,
  public.request_rate_limits, public.scenario_order_requests, public.simulation_sessions,
  public.spot_quote_history, public.staff_accounts, public.staff_login_limits,
  public.staff_sessions, public.storage_assets, public.storage_transactions,
  public.teaching_classes, public.teaching_organizations, public.telegram_chats,
  public.telegram_delivery, public.tournament_registrations, public.tournament_results,
  public.tournaments, public.trades, public.user_achievements,
  public.user_asset_balances, public.user_daily_rewards, public.user_notifications,
  public.user_preferences, public.user_stats, public.user_streak
from public, anon, authenticated, service_role;

-- open_learning_trade owns the receipt transaction (SECURITY DEFINER).
-- No caller needs direct access to scenario_order_requests.
grant select on table
  public.class_trade_notes, public.policy_versions, public.simulation_sessions,
  public.storage_assets, public.trades
to service_role;

-- Settlement and reward history is append-only for the service role.
grant select, insert on table
  public.course_attempts, public.course_identity_claims, public.organization_teachers,
  public.storage_transactions, public.teaching_classes, public.tournament_results,
  public.user_achievements, public.user_daily_rewards
to service_role;

grant select, insert, update on table
  public.asset_quotes, public.class_lessons, public.class_positions,
  public.class_progress, public.class_wallets, public.course_lessons,
  public.course_progress, public.course_remediation, public.earn_accruals,
  public.learning_assessments, public.spot_quote_history, public.teaching_organizations,
  public.telegram_chats, public.user_asset_balances, public.user_notifications,
  public.user_preferences, public.user_stats, public.user_streak
to service_role;

-- Failed signups require cleanup. User deletion remains an admin API operation.
grant select, delete on table
  public.email_signup_tickets, public.google_signup_requests
to service_role;

grant select, update, delete on table
  public.app_users
to service_role;

grant select, insert, delete on table
  public.tournament_registrations
to service_role;

-- Row locks in invoker functions require UPDATE (including class membership).
grant select, insert, update, delete on table
  public.app_sessions, public.class_members, public.contact_messages,
  public.request_rate_limits, public.staff_accounts, public.staff_login_limits,
  public.staff_sessions, public.telegram_delivery, public.tournaments
to service_role;

-- Identity allocation only. Delivery claims never reset the sequence.
revoke all on sequence public.telegram_delivery_id_seq from public, anon, authenticated, service_role;
grant usage on sequence public.telegram_delivery_id_seq to service_role;

-- Remove automatic EXECUTE grants on trigger-only and owner-only helpers.
revoke all on function
  public.accept_email_signup(), public.invalidate_course_practice(),
  public.live_tick(public.simulation_sessions,timestamptz),
  public.process_live_session(uuid,uuid,timestamptz),
  public.set_app_user_password(text,text,numeric,text),
  public.telegram_new_tournament(), public.telegram_reset_link()
from public, anon, authenticated, service_role;
