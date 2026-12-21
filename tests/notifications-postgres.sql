-- ONLY a fresh disposable local uniride_test_* database. NEVER hosted production.
-- psql -X -v ON_ERROR_STOP=1 -d uniride_test_push -f tests/notifications-postgres.sql
\set ON_ERROR_STOP on
\ir postgres-regression.sql
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF; END $$;
\ir ../supabase/manual/20261220_return_and_university_stops.sql
\ir ../supabase/manual/20261220_return_planning_v3.sql
\ir ../supabase/manual/20261220_notifications_v4.sql
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.uniride_notifications) THEN RAISE EXCEPTION 'Unexpected historical backfill'; END IF;
 IF has_function_privilege('authenticated','public.uniride_push_claim_v4()','EXECUTE') OR has_function_privilege('anon','public.uniride_notifications_v4(text,jsonb)','EXECUTE') OR has_table_privilege('authenticated','public.uniride_push_subscriptions','SELECT') OR has_table_privilege('authenticated','public.uniride_push_deliveries','SELECT') THEN RAISE EXCEPTION 'Queue/subscriptions or worker exposed'; END IF;
 IF has_function_privilege('authenticated','public.uniride_emit_v4(uuid,text,jsonb,text,timestamptz)','EXECUTE') THEN RAISE EXCEPTION 'Client can forge notifications'; END IF;
END $$;
BEGIN;
INSERT INTO public.universities(id,name) VALUES('00000000-0000-4000-8000-000000000030','Fixture university');
UPDATE public.profiles SET university_id='00000000-0000-4000-8000-000000000030' WHERE id='00000000-0000-4000-8000-000000000002';
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
SELECT public.uniride_notifications_v4('subscribe',jsonb_build_object('device_id','00000000-0000-4000-8000-000000000080','endpoint','https://fcm.googleapis.com/fcm/send/fixture','keys',jsonb_build_object('p256dh',repeat('a',87),'auth',repeat('b',22)),'detailed',true));
DO $$ BEGIN
 BEGIN
  PERFORM public.uniride_notifications_v4('subscribe',jsonb_build_object('device_id','00000000-0000-4000-8000-000000000081','endpoint','https://127.0.0.1/x','keys',jsonb_build_object('p256dh',repeat('a',87),'auth',repeat('b',22)),'detailed',true));
  RAISE EXCEPTION 'TEST accepted invalid endpoint';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST accepted invalid endpoint' THEN RAISE; END IF; END;
END $$;
INSERT INTO public.ride_requests(student_id,date,status,group_id) VALUES
('00000000-0000-4000-8000-000000000002',(now() AT TIME ZONE 'Asia/Damascus')::date+1,'pending','00000000-0000-4000-8000-000000000090'),
('00000000-0000-4000-8000-000000000002',(now() AT TIME ZONE 'Asia/Damascus')::date+2,'pending','00000000-0000-4000-8000-000000000090');
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.uniride_notifications WHERE kind='request_new')<>1 OR (SELECT jsonb_array_length(context->'dates') FROM public.uniride_notifications WHERE kind='request_new')<>2 THEN RAISE EXCEPTION 'Booking group split or lost dates'; END IF;
END $$;
SET CONSTRAINTS ALL DEFERRED;
SELECT set_config('request.jwt.claim.sub','fb17df96-81ef-4b10-80d4-99521abf3e62',true);
UPDATE public.ride_requests SET status='approved' WHERE group_id='00000000-0000-4000-8000-000000000090';
INSERT INTO public.rides(id,date,time,bus_id,route_type) VALUES('00000000-0000-4000-8000-000000000040',(now() AT TIME ZONE 'Asia/Damascus')::date+1,'07:30','00000000-0000-4000-8000-000000000020','go');
INSERT INTO public.ride_students VALUES('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000002');
INSERT INTO public.ride_university_stops(ride_id,university_id,position,eta,note) VALUES('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000030',1,'08:15','Fixture gate');
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ DECLARE notification uuid; BEGIN
 IF (SELECT count(*) FROM public.uniride_notifications WHERE kind='request_approved')<>1 OR (SELECT jsonb_array_length(context->'dates') FROM public.uniride_notifications WHERE kind='request_approved')<>2 THEN RAISE EXCEPTION 'Approval did not aggregate'; END IF;
 IF (SELECT count(*) FROM public.uniride_notifications WHERE kind='ride_assigned')<>1 OR (SELECT context->>'eta' FROM public.uniride_notifications WHERE kind='ride_assigned')<>'08:15:00' THEN RAISE EXCEPTION 'Assignment missed final ETA or duplicate stop event'; END IF;
 SELECT id INTO notification FROM public.uniride_notifications WHERE kind='ride_assigned';
 IF (SELECT count(*) FROM public.uniride_push_deliveries WHERE notification_id=notification)<>1 THEN RAISE EXCEPTION 'Duplicate device delivery'; END IF;
 BEGIN
  INSERT INTO public.wallet_transactions(student_id,amount,description,created_by) VALUES('00000000-0000-4000-8000-000000000002',99,'rollback fixture','fb17df96-81ef-4b10-80d4-99521abf3e62');
  RAISE EXCEPTION 'force rollback';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.uniride_notifications WHERE kind='wallet_changed') THEN RAISE EXCEPTION 'Rolled-back operation emitted notification'; END IF;
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.uniride_notifications) THEN RAISE EXCEPTION 'Foreign inbox leaked'; END IF;
 IF (public.uniride_notifications_v4('list','{}')->>'count')::integer<>0 THEN RAISE EXCEPTION 'RPC foreign inbox leaked'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $$ DECLARE result jsonb; BEGIN
 result:=public.uniride_notifications_v4('list','{}');
 IF (result->>'count')::integer<>2 THEN RAISE EXCEPTION 'Own inbox missing'; END IF;
 PERFORM public.uniride_notifications_v4('read-all','{}');
 IF (public.uniride_notifications_v4('summary','{}')->>'unread')::integer<>0 THEN RAISE EXCEPTION 'Read marker failed'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE jobs jsonb; job jsonb; BEGIN
 jobs:=public.uniride_push_claim_v4();
 IF jsonb_array_length(jobs)<>2 THEN RAISE EXCEPTION 'Expected two queued pushes'; END IF;
 IF jsonb_array_length(public.uniride_push_claim_v4())<>0 THEN RAISE EXCEPTION 'Lease claimed twice'; END IF;
 job:=jobs->0;
 IF NOT public.uniride_push_check_v4((job->>'id')::uuid,(job->>'lease_token')::uuid) THEN RAISE EXCEPTION 'Valid delivery rejected'; END IF;
 PERFORM public.uniride_push_finish_v4((job->>'id')::uuid,gen_random_uuid(),201);
 IF EXISTS(SELECT 1 FROM public.uniride_push_deliveries WHERE id=(job->>'id')::uuid AND status='sent') THEN RAISE EXCEPTION 'Wrong lease acknowledged'; END IF;
 PERFORM public.uniride_push_finish_v4((job->>'id')::uuid,(job->>'lease_token')::uuid,410);
 IF EXISTS(SELECT 1 FROM public.uniride_push_subscriptions WHERE active) THEN RAISE EXCEPTION 'Dead endpoint remained active'; END IF;
END $$;
ROLLBACK;
-- Separate transaction: daily reminder idempotency, with no business writes.
BEGIN;
INSERT INTO public.rides(id,date,time,bus_id,route_type) VALUES('00000000-0000-4000-8000-000000000041',(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date,(clock_timestamp() AT TIME ZONE 'Asia/Damascus'+interval '10 minutes')::time,'00000000-0000-4000-8000-000000000020','go');
INSERT INTO public.ride_students VALUES('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000002');
SET CONSTRAINTS ALL IMMEDIATE;
DO $$ DECLARE before_wallets jsonb; BEGIN
 SELECT jsonb_agg(to_jsonb(w)) INTO before_wallets FROM public.wallets w;
 IF (clock_timestamp() AT TIME ZONE 'Asia/Damascus')::time>'23:45' THEN RAISE NOTICE 'SKIP near-midnight reminder'; RETURN; END IF;
 PERFORM public.uniride_reminders_v4(); PERFORM public.uniride_reminders_v4();
 IF (SELECT count(*) FROM public.uniride_notifications WHERE kind='ride_reminder')<>1 THEN RAISE EXCEPTION 'Reminder repeated'; END IF;
 IF before_wallets IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(w)) FROM public.wallets w) THEN RAISE EXCEPTION 'Reminder changed wallet'; END IF;
END $$;
ROLLBACK;
