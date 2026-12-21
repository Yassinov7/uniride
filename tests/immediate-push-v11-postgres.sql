-- ONLY a fresh disposable uniride_test_* database. NEVER Supabase/production.
-- HTTP and Vault are local fakes. This script cannot send any real push.
\set ON_ERROR_STOP on
\ir debt-reminders-v10-postgres.sql
CREATE SCHEMA net;
CREATE TABLE net.http_request_queue(id bigserial PRIMARY KEY,url text,headers jsonb,body jsonb);
GRANT SELECT ON net.http_request_queue TO PUBLIC,anon,authenticated;
CREATE FUNCTION net.http_post(url text,body jsonb DEFAULT '{}',params jsonb DEFAULT '{}',headers jsonb DEFAULT '{}',timeout_milliseconds integer DEFAULT 1000) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE request_id bigint;
BEGIN
 IF current_setting('test.net_fail',true)='1' THEN RAISE EXCEPTION 'fixture network failure'; END IF;
 INSERT INTO net.http_request_queue(url,headers,body) VALUES($1,$4,$2) RETURNING id INTO request_id;
 RETURN request_id;
END $$;
CREATE SCHEMA vault;
CREATE TABLE vault.secrets(name text PRIMARY KEY,decrypted_secret text);
CREATE VIEW vault.decrypted_secrets AS SELECT * FROM vault.secrets;
\ir ../supabase/manual/20261222_immediate_push_v11.sql
BEGIN;
DO $test$
DECLARE a jsonb; b jsonb; replacement jsonb;
BEGIN
 IF (SELECT enabled FROM public.uniride_push_runtime_v11 WHERE id) THEN RAISE EXCEPTION 'Wake unexpectedly enabled'; END IF;
 IF has_function_privilege('authenticated','public.uniride_push_claim_v11(boolean,integer)','EXECUTE') OR has_table_privilege('authenticated','public.uniride_push_runtime_v11','SELECT') OR has_table_privilege('anon','net.http_request_queue','SELECT') THEN RAISE EXCEPTION 'Worker/config/headers exposed'; END IF;
 a:=public.uniride_push_worker_acquire_v11(); b:=public.uniride_push_worker_acquire_v11();
 IF a->>'slot'=b->>'slot' OR public.uniride_push_worker_acquire_v11() IS NOT NULL THEN RAISE EXCEPTION 'Two-runner bound failed'; END IF;
 IF (public.uniride_push_worker_release_v11((a->>'slot')::integer,gen_random_uuid())->>'released')::boolean THEN RAISE EXCEPTION 'Foreign lease released'; END IF;
 UPDATE public.uniride_push_workers_v11 SET lease_until=now()-interval '1 second' WHERE slot=(a->>'slot')::integer;
 replacement:=public.uniride_push_worker_acquire_v11();
 IF replacement->>'token'=a->>'token' OR (public.uniride_push_worker_release_v11((a->>'slot')::integer,(a->>'token')::uuid)->>'released')::boolean THEN RAISE EXCEPTION 'Expired runner token was reused'; END IF;
 UPDATE public.uniride_push_workers_v11 SET token=NULL,lease_until='-infinity';
END $test$;
INSERT INTO vault.secrets VALUES('uniride_push_dispatch_secret',repeat('fixture-only-',4));
UPDATE public.uniride_push_runtime_v11 SET enabled=true,dispatch_url='https://' || repeat('a',20) || '.supabase.co/functions/v1/push-dispatch' WHERE id;
INSERT INTO public.uniride_push_subscriptions(id,recipient_id,device_id,endpoint,keys) VALUES('00000000-0000-4000-8000-000000001100','00000000-0000-4000-8000-000000000002',gen_random_uuid(),'https://fcm.googleapis.com/fcm/send/fixture-v11','{}');
INSERT INTO public.uniride_notifications(recipient_id,kind,context,scope_key,event_key,expires_at)
SELECT '00000000-0000-4000-8000-000000000002','test','{}','fixture-v11:'||i,'fixture-v11:'||i,now()+interval '1 hour' FROM generate_series(1,800) i;
UPDATE public.uniride_notifications SET kind='return_ready' WHERE event_key='fixture-v11:800';
INSERT INTO public.uniride_push_deliveries(notification_id,subscription_id)
SELECT id,'00000000-0000-4000-8000-000000001100' FROM public.uniride_notifications WHERE event_key LIKE 'fixture-v11:%';
SET CONSTRAINTS push_outbox_wake_v11 IMMEDIATE;
DO $test$
DECLARE batch jsonb; proof jsonb; receipts jsonb; validation jsonb; health jsonb;
BEGIN
 IF (SELECT count(*) FROM net.http_request_queue)<>2 THEN RAISE EXCEPTION 'Bulk insert did not coalesce into two wake requests'; END IF;
 batch:=public.uniride_push_claim_v11(false,20);
 IF jsonb_array_length(batch)<>20 OR batch->0->'notification'->>'kind'<>'return_ready' THEN RAISE EXCEPTION 'Claim bound/priority failed'; END IF;
 SELECT jsonb_agg(jsonb_build_object('id',value->>'id','token',value->>'lease_token')) INTO proof FROM jsonb_array_elements(batch) WITH ORDINALITY j(value,idx) WHERE idx<=10;
 validation:=public.uniride_push_check_batch_v11(proof);
 IF jsonb_array_length(validation)<>10 OR EXISTS(SELECT 1 FROM jsonb_array_elements(validation) v WHERE NOT (v->>'valid')::boolean) THEN RAISE EXCEPTION 'Valid claims rejected'; END IF;
 SELECT jsonb_agg(value||jsonb_build_object('code',201)) INTO receipts FROM jsonb_array_elements(proof);
 IF (public.uniride_push_finish_batch_v11(receipts)->>'acknowledged')::integer<>10 THEN RAISE EXCEPTION 'Batch acknowledgement failed'; END IF;
 SELECT jsonb_agg(jsonb_build_object('id',value->>'id','token',value->>'lease_token','code',499)) INTO receipts FROM jsonb_array_elements(batch) WITH ORDINALITY j(value,idx) WHERE idx>10;
 UPDATE public.uniride_push_deliveries SET lease_until=now()-interval '1 second' WHERE id IN(SELECT (value->>'id')::uuid FROM jsonb_array_elements(receipts));
 IF (public.uniride_push_finish_batch_v11(receipts)->>'acknowledged')::integer<>0 OR EXISTS(SELECT 1 FROM public.uniride_push_deliveries WHERE id IN(SELECT (value->>'id')::uuid FROM jsonb_array_elements(receipts)) AND status='cancelled') THEN RAISE EXCEPTION 'Expired unsent jobs were cancelled'; END IF;
 PERFORM public.uniride_push_claim_v11(false,20);
 IF (public.uniride_push_finish_batch_v11(receipts)->>'acknowledged')::integer<>0 THEN RAISE EXCEPTION 'Reclaimed job accepted an old token'; END IF;
 PERFORM set_config('request.jwt.claim.sub','fb17df96-81ef-4b10-80d4-99521abf3e62',true);
 health:=public.uniride_push_health_v11();
 IF NOT (health->>'wake_configured')::boolean OR health::text LIKE '%fixture-only-%' THEN RAISE EXCEPTION 'Health leaked secret or misreported configuration'; END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 BEGIN
  PERFORM public.uniride_push_health_v11(); RAISE EXCEPTION 'TEST student saw queue health';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST student saw queue health' THEN RAISE; END IF; END;
 PERFORM set_config('test.net_fail','1',true);
 IF public.uniride_push_wake_v11()<>0 THEN RAISE EXCEPTION 'Failed enqueue reported success'; END IF;
 IF (SELECT last_wake_error FROM public.uniride_push_runtime_v11 WHERE id)<>'enqueue_failed' THEN RAISE EXCEPTION 'Safe wake failure marker missing'; END IF;
 RAISE NOTICE 'PASS two workers, coalesced wake, priority, batch checks/receipts, expired-lease recovery, private health and safe enqueue failures';
END $test$;
ROLLBACK;
