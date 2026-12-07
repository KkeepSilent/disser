-- Learner account. Existing balance and trades are preserved.
-- Run with psql; it prompts for the password so the credential is not kept in git.
\prompt 'Password for demo user edu: ' edu_password
insert into public.app_users(username,password_hash,balance,role)
values('edu',extensions.crypt(:'edu_password',extensions.gen_salt('bf',10)),25000,'user')
on conflict(username) do update set password_hash=excluded.password_hash,role='user',updated_at=now();
\unset edu_password
