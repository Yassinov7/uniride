-- ONLY a fresh disposable uniride_test_* database. Never production/Supabase.
-- Example: psql -X -v ON_ERROR_STOP=1 -d uniride_test_return_v7 -f tests/return-admin-v7-postgres.sql
\set ON_ERROR_STOP on
\ir return-planning-postgres.sql
\ir ../supabase/manual/20261221_admin_return_without_confirmation_v7.sql
BEGIN;
UPDATE public.buses SET capacity=1;
INSERT INTO public.rides(id,date,time,bus_id,route_type) VALUES
('00000000-0000-4000-8000-000000000740',(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date,'07:00','00000000-0000-4000-8000-000000000020','go');
INSERT INTO public.ride_students VALUES
('00000000-0000-4000-8000-000000000740','00000000-0000-4000-8000-000000000002'),
('00000000-0000-4000-8000-000000000740','00000000-0000-4000-8000-000000000003');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fb17df96-81ef-4b10-80d4-99521abf3e62',true);
DO $test$
DECLARE local_now timestamp:=clock_timestamp() AT TIME ZONE 'Asia/Damascus'; body jsonb; result jsonb; trip uuid;
    a uuid:='00000000-0000-4000-8000-000000000002'; b uuid:='00000000-0000-4000-8000-000000000003';
    initial_balance numeric; initial_count bigint; initial_candidates bigint;
BEGIN
 IF local_now::time >= '23:57' THEN RAISE NOTICE 'SKIP timed creation: rerun before 23:57 Damascus'; RETURN; END IF;
 SELECT balance INTO initial_balance FROM public.wallets WHERE student_id=a;
 SELECT count(*) INTO initial_count FROM public.wallet_transactions;
 SELECT count(*) INTO initial_candidates FROM public.return_candidates;
 body:=jsonb_build_object('date',local_now::date,'time',(local_now+interval '1 minute')::time,'bus_id','00000000-0000-4000-8000-000000000020','students',jsonb_build_array(a),'stops','[]'::jsonb);
 result:=public.uniride_admin_action_v1('create-return',body,'00000000-0000-4000-8000-000000000750');
 trip:=(result->'ride_ids'->>0)::uuid;
 IF result IS DISTINCT FROM public.uniride_admin_action_v1('create-return',body,'00000000-0000-4000-8000-000000000750') THEN RAISE EXCEPTION 'Retry changed result'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=trip AND student_id=a) THEN RAISE EXCEPTION 'Unconfirmed passenger missing'; END IF;
 BEGIN
  PERFORM public.uniride_admin_action_v1('add-student',jsonb_build_object('ride_id',trip,'student_id',b),'00000000-0000-4000-8000-000000000751');
  RAISE EXCEPTION 'TEST expected full bus refusal';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST expected full bus refusal' THEN RAISE; END IF; END;
 -- Raise capacity under the fixture owner outside this block before testing add.
 IF initial_candidates<>(SELECT count(*) FROM public.return_candidates) THEN RAISE EXCEPTION 'Forged student confirmation'; END IF;
 IF initial_count<>(SELECT count(*) FROM public.wallet_transactions) OR initial_balance IS DISTINCT FROM (SELECT balance FROM public.wallets WHERE student_id=a) THEN RAISE EXCEPTION 'Return changed finances'; END IF;
 PERFORM set_config('test.v7.trip',trip::text,true);
END $test$;
RESET ROLE;
UPDATE public.buses SET capacity=2;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE trip uuid:=nullif(current_setting('test.v7.trip',true),'')::uuid; b uuid:='00000000-0000-4000-8000-000000000003'; result jsonb; body jsonb; initial_count bigint; initial_candidates bigint;
BEGIN
 IF trip IS NULL THEN RETURN; END IF;
 SELECT count(*) INTO initial_count FROM public.wallet_transactions;
 SELECT count(*) INTO initial_candidates FROM public.return_candidates;
 body:=jsonb_build_object('ride_id',trip,'student_id',b);
 result:=public.uniride_admin_action_v1('add-student',body,'00000000-0000-4000-8000-000000000752');
 IF result IS DISTINCT FROM public.uniride_admin_action_v1('add-student',body,'00000000-0000-4000-8000-000000000752') THEN RAISE EXCEPTION 'Add retry changed result'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=trip AND student_id=b) THEN RAISE EXCEPTION 'Unconfirmed add missing'; END IF;
 BEGIN
  PERFORM public.uniride_admin_action_v1('add-student',body,'00000000-0000-4000-8000-000000000753');
  RAISE EXCEPTION 'TEST duplicate allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST duplicate allowed' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub',b::text,true);
 BEGIN
  PERFORM public.uniride_admin_action_v1('add-student',body,'00000000-0000-4000-8000-000000000754');
  RAISE EXCEPTION 'TEST student admin action allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST student admin action allowed' THEN RAISE; END IF; END;
 IF initial_candidates<>(SELECT count(*) FROM public.return_candidates) OR initial_count<>(SELECT count(*) FROM public.wallet_transactions) THEN RAISE EXCEPTION 'Confirmation or financial side effect'; END IF;
 RAISE NOTICE 'PASS unconfirmed creation/add, capacity, replay, duplicates, role and no financial/confirmation side effects';
END $test$;
ROLLBACK;
