-- Configure marketlab_url and marketlab_cron_secret in Supabase Vault first.
create extension if not exists pg_net;
select cron.schedule('marketlab-telegram', '*/5 * * * *', $job$
  select net.http_post(
    url := rtrim(site.decrypted_secret,'/') || '/api/telegram/dispatch',
    headers := jsonb_build_object('Authorization','Bearer ' || secret.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  ) from vault.decrypted_secrets site cross join vault.decrypted_secrets secret
  where site.name='marketlab_url' and secret.name='marketlab_cron_secret';
$job$);
