-- ONLY a fresh disposable uniride_test_* database. Never production/Supabase.
-- Example: psql -X -v ON_ERROR_STOP=1 -d uniride_test_return -f tests/return-v2-postgres.sql
-- The included suite first enforces a fresh empty database and installs fixtures/v1.
\set ON_ERROR_STOP on
\ir postgres-regression.sql
\ir ../supabase/manual/20261220_return_and_university_stops.sql
BEGIN;
INSERT INTO public.universities(id,name) VALUES
('00000000-0000-4000-8000-000000000030','Fixture university A'),
('00000000-0000-4000-8000-000000000031','Fixture university B');
UPDATE public.profiles SET university_id='00000000-0000-4000-8000-000000000030' WHERE id='00000000-0000-4000-8000-000000000002';
UPDATE public.profiles SET university_id='00000000-0000-4000-8000-000000000031' WHERE id='00000000-0000-4000-8000-000000000003';
UPDATE public.buses SET capacity=1;
INSERT INTO public.rides(id,date,time,bus_id,route_type) VALUES
('00000000-0000-4000-8000-000000000040',(now() AT TIME ZONE 'Asia/Damascus')::date,'07:00','00000000-0000-4000-8000-000000000020','go'),
('00000000-0000-4000-8000-000000000041',(now() AT TIME ZONE 'Asia/Damascus')::date,'23:59','00000000-0000-4000-8000-000000000021','return');
INSERT INTO public.ride_students VALUES
('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000002'),
('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000003'),
('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000003');
INSERT INTO public.return_candidates(student_id,date,assigned) VALUES
('00000000-0000-4000-8000-000000000002',(now() AT TIME ZONE 'Asia/Damascus')::date,false),
('00000000-0000-4000-8000-000000000003',(now() AT TIME ZONE 'Asia/Damascus')::date,true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fb17df96-81ef-4b10-80d4-99521abf3e62',true);
DO $test$
DECLARE local_now timestamp := clock_timestamp() AT TIME ZONE 'Asia/Damascus'; body jsonb; result jsonb; trip uuid; initial_balance numeric; initial_count bigint; expected_eta time; before_stops jsonb;
BEGIN
    IF local_now::time >= '23:57' THEN RAISE NOTICE 'SKIP timed creation: insufficient same-day time; rerun before 23:57 Damascus.'; RETURN; END IF;
    SELECT balance INTO initial_balance FROM public.wallets WHERE student_id='00000000-0000-4000-8000-000000000002';
    SELECT count(*) INTO initial_count FROM public.wallet_transactions;
    expected_eta := (local_now + interval '2 minutes')::time;
    body := jsonb_build_object('date',local_now::date,'time',(local_now + interval '1 minute')::time,'bus_id','00000000-0000-4000-8000-000000000020',
      'students',jsonb_build_array('00000000-0000-4000-8000-000000000002'),
      'stops',jsonb_build_array(jsonb_build_object('university_id','00000000-0000-4000-8000-000000000030','eta',expected_eta,'note','fixture gate')));
    result := public.uniride_admin_action_v1('create-return',body,'00000000-0000-4000-8000-000000000900');
    trip := (result->'ride_ids'->>0)::uuid;
    IF result IS DISTINCT FROM public.uniride_admin_action_v1('create-return',body,'00000000-0000-4000-8000-000000000900') THEN RAISE EXCEPTION 'Return retry acknowledgement differs'; END IF;
    IF initial_balance IS DISTINCT FROM (SELECT balance FROM public.wallets WHERE student_id='00000000-0000-4000-8000-000000000002') OR initial_count <> (SELECT count(*) FROM public.wallet_transactions) THEN RAISE EXCEPTION 'Return changed finances'; END IF;
    IF (SELECT count(*) FROM public.ride_students WHERE ride_id=trip) <> 1 OR NOT EXISTS(SELECT 1 FROM public.ride_university_stops WHERE ride_id=trip AND ride_university_stops.eta=expected_eta) THEN RAISE EXCEPTION 'Missing assignment or ETA'; END IF;
    BEGIN
        PERFORM public.uniride_admin_action_v1('remove-student',jsonb_build_object('ride_id',trip,'student_id','00000000-0000-4000-8000-000000000002','refund',true),'00000000-0000-4000-8000-000000000901');
        RAISE EXCEPTION 'TEST expected refund refusal';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST expected refund refusal' THEN RAISE; END IF; END;
    BEGIN
        PERFORM public.uniride_admin_action_v1('transfer-student',jsonb_build_object('ride_id',trip,'student_id','00000000-0000-4000-8000-000000000002','to_ride_id','00000000-0000-4000-8000-000000000041'),'00000000-0000-4000-8000-000000000902');
        RAISE EXCEPTION 'TEST expected full bus refusal';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST expected full bus refusal' THEN RAISE; END IF; END;
    SELECT jsonb_agg(to_jsonb(s)) INTO before_stops FROM public.ride_university_stops s WHERE ride_id=trip;
    BEGIN
        PERFORM public.uniride_admin_action_v1('set-ride-stops',jsonb_build_object('ride_id',trip,'stops',jsonb_build_array(jsonb_build_object('university_id','00000000-0000-4000-8000-000000000031','eta',expected_eta,'note','foreign university'))),'00000000-0000-4000-8000-000000000903');
        RAISE EXCEPTION 'TEST expected university refusal';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST expected university refusal' THEN RAISE; END IF; END;
    IF before_stops IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(s)) FROM public.ride_university_stops s WHERE ride_id=trip) THEN RAISE EXCEPTION 'ETA replacement escaped rollback'; END IF;
    RAISE NOTICE 'PASS return creation/retry, no financial effect, full target bus, refund prohibition and ETA rollback';
END;
$test$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $student$
BEGIN
    IF (public.uniride_confirm_return_v2((clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date)->>'confirmed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Confirmation retry not idempotent'; END IF;
    BEGIN
        INSERT INTO public.return_candidates(student_id,date) VALUES('00000000-0000-4000-8000-000000000002',current_date);
        RAISE EXCEPTION 'TEST direct insertion was allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
        PERFORM public.uniride_confirm_return_v2((clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date - 1);
        RAISE EXCEPTION 'TEST wrong-day confirmation was allowed';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST wrong-day confirmation was allowed' THEN RAISE; END IF; END;
    RAISE NOTICE 'PASS own confirmation replay, direct-write refusal and wrong-day refusal';
END;
$student$;
ROLLBACK;
