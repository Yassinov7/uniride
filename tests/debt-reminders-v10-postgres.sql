-- ONLY a fresh disposable local uniride_test_* database. Never production.
\set ON_ERROR_STOP on
\ir notifications-postgres.sql
\ir ../supabase/manual/20261221_experience_policy_v5.sql
\ir ../supabase/manual/20261222_daily_debt_reminders_v10.sql
BEGIN;
UPDATE public.wallets SET balance=-12.5 WHERE student_id='00000000-0000-4000-8000-000000000002';
INSERT INTO public.wallets(student_id,balance) VALUES('00000000-0000-4000-8000-000000000003',0) ON CONFLICT(student_id) DO UPDATE SET balance=0;
DO $test$
DECLARE day date:=(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date+7; deadline date;
 a uuid:='00000000-0000-4000-8000-000000000002'; before_count bigint; value integer;
BEGIN
 SELECT count(*) INTO before_count FROM public.wallet_transactions;
 PERFORM public.uniride_debt_reminders_v10((day+time '13:59:59') AT TIME ZONE 'Asia/Damascus');
 IF EXISTS(SELECT 1 FROM public.uniride_notifications WHERE kind='wallet_debt_reminder' AND context->>'reminder_date'=day::text) THEN RAISE EXCEPTION 'Reminder before 14:00'; END IF;
 PERFORM public.uniride_debt_reminders_v10((day+time '14:00') AT TIME ZONE 'Asia/Damascus');
 PERFORM public.uniride_debt_reminders_v10((day+time '14:01') AT TIME ZONE 'Asia/Damascus');
 IF (SELECT count(*) FROM public.uniride_notifications WHERE kind='wallet_debt_reminder' AND context->>'reminder_date'=day::text)<>1 THEN RAISE EXCEPTION 'Daily duplicate or zero-wallet reminder'; END IF;
 SELECT (context->>'deadline_date')::date INTO deadline FROM public.uniride_notifications WHERE recipient_id=a AND scope_key='debt:daily:'||day::text;
 IF extract(dow FROM deadline)<>4 OR deadline<day OR deadline>day+6 THEN RAISE EXCEPTION 'Deadline is not the next inclusive Thursday'; END IF;
 UPDATE public.wallets SET balance=0 WHERE student_id=a;
 PERFORM public.uniride_debt_reminders_v10((day+1+time '14:00') AT TIME ZONE 'Asia/Damascus');
 IF EXISTS(SELECT 1 FROM public.uniride_notifications WHERE kind='wallet_debt_reminder' AND context->>'reminder_date'=(day+1)::text) THEN RAISE EXCEPTION 'Reminder for paid wallet'; END IF;
 UPDATE public.wallets SET balance=-9 WHERE student_id=a;
 PERFORM public.uniride_debt_reminders_v10((day+1+time '14:00') AT TIME ZONE 'Asia/Damascus');
 IF (SELECT count(*) FROM public.uniride_notifications WHERE kind='wallet_debt_reminder' AND context->>'reminder_date'=(day+1)::text)<>1 THEN RAISE EXCEPTION 'Next-day reminder missing'; END IF;
 FOREACH value IN ARRAY ARRAY[1,2,3,4,180] LOOP UPDATE public.uniride_experience_policy SET ride_reminder_minutes=value WHERE id; END LOOP;
 BEGIN
  UPDATE public.uniride_experience_policy SET ride_reminder_minutes=0 WHERE id;
  RAISE EXCEPTION 'TEST zero-minute reminder accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF before_count<>(SELECT count(*) FROM public.wallet_transactions) OR (SELECT balance FROM public.wallets WHERE student_id=a)<>-9 THEN RAISE EXCEPTION 'Reminder mutated money'; END IF;
 IF has_function_privilege('authenticated','public.uniride_debt_reminders_v10(timestamptz)','EXECUTE') OR has_function_privilege('service_role','public.uniride_debt_reminders_v10(timestamptz)','EXECUTE') THEN RAISE EXCEPTION 'Simulated clock helper exposed'; END IF;
END $test$;
INSERT INTO public.uniride_push_subscriptions(id,recipient_id,device_id,endpoint,keys) VALUES('00000000-0000-4000-8000-000000001000','00000000-0000-4000-8000-000000000002',gen_random_uuid(),'https://fcm.googleapis.com/fcm/send/debt-fixture','{}');
DO $test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000002'; job uuid; token uuid:=gen_random_uuid();
BEGIN
 PERFORM public.uniride_emit_v4(a,'wallet_debt_reminder',jsonb_build_object('balance','-9','reminder_date',(now() AT TIME ZONE 'Asia/Damascus')::date),'fixture:debt',now()+interval '1 hour');
 UPDATE public.uniride_push_deliveries d SET status='sending',lease_until=now()+interval '2 minutes',lease_token=token FROM public.uniride_notifications n WHERE d.notification_id=n.id AND n.scope_key='fixture:debt' RETURNING d.id INTO job;
 IF NOT public.uniride_push_check_v4(job,token) THEN RAISE EXCEPTION 'Current negative balance refused'; END IF;
 UPDATE public.wallets SET balance=0 WHERE student_id=a;
 IF public.uniride_push_check_v4(job,token) THEN RAISE EXCEPTION 'Paid reminder still valid'; END IF;
 UPDATE public.wallets SET balance=-8 WHERE student_id=a;
 IF public.uniride_push_check_v4(job,token) THEN RAISE EXCEPTION 'Outdated amount still valid'; END IF;
 RAISE NOTICE 'PASS daily cutoff/dedupe, Thursday deadline, paid/stale cancellation, 1-minute minimum and no money writes';
END $test$;
ROLLBACK;
