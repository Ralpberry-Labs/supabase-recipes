-- Call the cleanup-done-todos Edge Function every night at 03:00 UTC with pg_cron + pg_net.
-- Run in the SQL editor (not a migration) after enabling the pg_cron and pg_net extensions.
-- Store the URL and secret key in Vault instead of hard-coding them:
select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
select vault.create_secret('sb_secret_...', 'cron_secret_key');

select cron.schedule(
  'cleanup-done-todos',
  '0 3 * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/cleanup-done-todos',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret_key')
    ),
    body    := '{}'::jsonb
  );
  $$
);

-- Inspect and remove:
-- select * from cron.job;
-- select * from cron.job_run_details order by start_time desc limit 10;
-- select cron.unschedule('cleanup-done-todos');
