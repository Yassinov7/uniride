-- ONLY a fresh, disposable local uniride_test_* database. NEVER Supabase/production.
-- Includes a guard that refuses any nonempty/non-test database.
-- psql -X -v ON_ERROR_STOP=1 -d uniride_test_daily_v15 -f tests/daily-booking-v15-postgres.sql
\set ON_ERROR_STOP on
\ir notifications-postgres.sql
\ir ../supabase/manual/20261221_experience_policy_v5.sql
\ir ../supabase/manual/20261221_return_confirmation_time_v8.sql
\ir ../supabase/manual/20261223_student_experience_v12.sql
\ir ../supabase/manual/20261223_booking_policy_draft_v14.sql
\ir ../supabase/manual/20261223_daily_booking_finance_v15.sql
BEGIN;
SELECT set_config('request.jwt.claim.sub','fb17df96-81ef-4b10-80d4-99521abf3e62',true);
UPDATE public.uniride_booking_policy_draft SET policy=policy||'{"go_share_percent":30,"link_directions":false,"charge_event":"request_approval","return_charge_event":"ride_assignment"}'::jsonb;
SELECT public.uniride_booking_control_v15(true,1);
DO $test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000002'; b uuid:='00000000-0000-4000-8000-000000000003'; admin uuid:='fb17df96-81ef-4b10-80d4-99521abf3e62'; test_group uuid:=gen_random_uuid(); key_id uuid:=gen_random_uuid(); base date:=(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date+2; result jsonb; quote jsonb; rid uuid; trip uuid; saved_cutoff timestamptz; before_count integer; amount numeric; req_count integer;
BEGIN
 IF (SELECT enabled FROM public.uniride_booking_runtime_v15 WHERE id) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Activation failed'; END IF;
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 result:=public.uniride_booking_action_v15('request-create',jsonb_build_object('dates',jsonb_build_array(base),'group_id',test_group,'repeat',2,'policy_version',1,'experience_version',1,'expected_fare','10'),key_id);
 IF jsonb_array_length(result)<>2 OR (SELECT balance FROM public.wallets WHERE student_id=a)<>100 THEN RAISE EXCEPTION 'Creation charged early or lost recurrence'; END IF;
 rid:=(result->0->>'id')::uuid;
 IF result IS DISTINCT FROM public.uniride_booking_action_v15('request-create',jsonb_build_object('dates',jsonb_build_array(base),'group_id',test_group,'repeat',2,'policy_version',1,'experience_version',1,'expected_fare','10'),key_id) THEN RAISE EXCEPTION 'Create replay changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.uniride_daily_bookings_v15 WHERE request_id=rid AND total=10 AND go_fare=3 AND return_fare=7) THEN RAISE EXCEPTION 'Admin split was not applied'; END IF;
 SELECT cutoff INTO saved_cutoff FROM public.uniride_daily_bookings_v15 WHERE request_id=rid;
 UPDATE public.uniride_experience_policy SET cancellation_days_before=0,cancellation_cutoff='23:59',version=version+1 WHERE id;
 IF saved_cutoff IS DISTINCT FROM (SELECT cutoff FROM public.uniride_daily_bookings_v15 WHERE request_id=rid) THEN RAISE EXCEPTION 'Old cutoff repriced'; END IF;
 PERFORM set_config('request.jwt.claim.sub',admin::text,true);
 PERFORM public.uniride_booking_action_v15('request-status',jsonb_build_object('group_id',test_group,'student_id',a,'status','approved'),gen_random_uuid());
 IF (SELECT balance FROM public.wallets WHERE student_id=a)<>94 THEN RAISE EXCEPTION 'Approval must charge 2 go legs only'; END IF;
 result:=public.uniride_admin_action_v1('create-go',jsonb_build_object('date',base,'time','07:00','bus_id','00000000-0000-4000-8000-000000000020','students',jsonb_build_array(a),'repeat',2),gen_random_uuid());
 IF (SELECT balance FROM public.wallets WHERE student_id=a)<>94 THEN RAISE EXCEPTION 'Assignment double charged approval'; END IF;
 INSERT INTO public.rides(date,time,bus_id,route_type) VALUES(base,'15:00','00000000-0000-4000-8000-000000000020','return') RETURNING id INTO trip;
 INSERT INTO public.ride_students(ride_id,student_id) VALUES(trip,a);
 IF (SELECT balance FROM public.wallets WHERE student_id=a)<>87 THEN RAISE EXCEPTION 'Return leg charge missing'; END IF;
 PERFORM set_config('request.jwt.claim.sub',b::text,true);
 BEGIN
  PERFORM public.uniride_booking_action_v15('cancel-preview',jsonb_build_object('request_id',rid,'scope','single'));
  RAISE EXCEPTION 'TEST unauthorized preview accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST unauthorized preview accepted' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 quote:=public.uniride_booking_action_v15('cancel-preview',jsonb_build_object('request_id',rid,'scope','following'));
 IF (quote->>'refundable')::numeric<>13 OR jsonb_array_length(quote->'days')<>2 THEN RAISE EXCEPTION 'Cancellation quote scope/money incorrect'; END IF;
 key_id:=gen_random_uuid();
 result:=public.uniride_booking_action_v15('request-cancel',jsonb_build_object('request_id',rid,'scope','following','expected_refund',quote->>'refundable'),key_id);
 IF (SELECT balance FROM public.wallets WHERE student_id=a)<>100 THEN RAISE EXCEPTION 'Actual charges not refunded'; END IF;
 IF result IS DISTINCT FROM public.uniride_booking_action_v15('request-cancel',jsonb_build_object('request_id',rid,'scope','following','expected_refund',quote->>'refundable'),key_id) OR (SELECT balance FROM public.wallets WHERE student_id=a)<>100 THEN RAISE EXCEPTION 'Cancellation replay refunded twice'; END IF;
 -- Switch to submission charging and an unequal 80/20 split; old snapshots stay 30/70.
 PERFORM set_config('request.jwt.claim.sub',admin::text,true);
 UPDATE public.uniride_booking_policy_draft SET policy=policy||'{"go_share_percent":80,"link_directions":true,"charge_event":"request_submit","return_charge_event":"request_submit"}'::jsonb,version=2;
 PERFORM public.uniride_booking_control_v15(true,2);
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 test_group:=gen_random_uuid();
 result:=public.uniride_booking_action_v15('request-create',jsonb_build_object('dates',jsonb_build_array(base+1),'group_id',test_group,'repeat',1,'policy_version',2,'experience_version',2,'expected_fare','10'),gen_random_uuid());
 rid:=(result->0->>'id')::uuid;
 IF (SELECT balance FROM public.wallets WHERE student_id=a)<>90 OR (SELECT go_fare FROM public.uniride_daily_bookings_v15 WHERE request_id=rid)<>8 THEN RAISE EXCEPTION 'Submission/split wrong'; END IF;
 UPDATE public.uniride_daily_bookings_v15 SET cutoff=statement_timestamp() WHERE request_id=rid;
 quote:=public.uniride_booking_action_v15('cancel-preview',jsonb_build_object('request_id',rid,'scope','single'));
 IF (quote->>'refundable')::numeric<>0 THEN RAISE EXCEPTION 'Refund allowed at exact cutoff'; END IF;
 PERFORM public.uniride_booking_action_v15('request-cancel',jsonb_build_object('request_id',rid,'scope','single','expected_refund','0'),gen_random_uuid());
 IF (SELECT balance FROM public.wallets WHERE student_id=a)<>90 THEN RAISE EXCEPTION 'After-cutoff cancellation refunded'; END IF;
 -- A failed batch must not leave requests, operation keys, or partial financial entries.
 PERFORM set_config('request.jwt.claim.sub',b::text,true); test_group:=gen_random_uuid(); key_id:=gen_random_uuid();
 BEGIN
  PERFORM public.uniride_booking_action_v15('request-create',jsonb_build_object('dates',jsonb_build_array(base+3),'group_id',test_group,'repeat',2,'policy_version',2,'experience_version',2,'expected_fare','10'),key_id);
  RAISE EXCEPTION 'TEST missing wallet accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST missing wallet accepted' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM public.ride_requests q WHERE q.group_id=test_group AND q.student_id=b) OR EXISTS(SELECT 1 FROM public.uniride_operation_keys_v1 WHERE operation_key=key_id) THEN RAISE EXCEPTION 'Failure left partial rows'; END IF;
 IF has_function_privilege('authenticated','public.uniride_booking_post_v15(uuid,text,text,numeric)','EXECUTE') OR has_table_privilege('authenticated','public.ride_requests','INSERT') THEN RAISE EXCEPTION 'Financial/direct request writes exposed'; END IF;
 IF (SELECT balance FROM public.wallets WHERE student_id=a) IS DISTINCT FROM 100+(SELECT coalesce(sum(amount),0) FROM public.wallet_transactions WHERE student_id=a) THEN RAISE EXCEPTION 'Balance/transactions differ'; END IF;
END $test$;
ROLLBACK;
