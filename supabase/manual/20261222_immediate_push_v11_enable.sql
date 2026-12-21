-- Configuration step, AFTER deploying the new worker and installing v11.
-- First store the EXISTING PUSH_DISPATCH_SECRET in Supabase Vault under the
-- name uniride_push_dispatch_secret. Never paste the value into this file/Git.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $guard$ BEGIN
 IF to_regclass('public.uniride_push_runtime_v11') IS NULL THEN RAISE EXCEPTION 'Apply v11 first.'; END IF;
 IF to_regclass('vault.decrypted_secrets') IS NULL OR to_regclass('net.http_request_queue') IS NULL THEN RAISE EXCEPTION 'Enable Supabase Vault and pg_net first.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM vault.decrypted_secrets WHERE name='uniride_push_dispatch_secret' AND length(decrypted_secret) BETWEEN 32 AND 512 AND decrypted_secret !~ '[[:cntrl:]]') THEN RAISE EXCEPTION 'Add the existing dispatch secret to Vault first.'; END IF;
END $guard$;
UPDATE public.uniride_push_runtime_v11 SET enabled=true,dispatch_url='https://zveuatogdgdzsqrmxbau.supabase.co/functions/v1/push-dispatch',last_wake_error=NULL WHERE id;
SELECT public.uniride_push_wake_v11() AS workers_requested;
COMMIT;
