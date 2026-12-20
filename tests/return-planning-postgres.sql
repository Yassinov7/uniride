-- ONLY a fresh disposable uniride_test_* database. Never production/Supabase.
-- Example: psql -X -v ON_ERROR_STOP=1 -d uniride_test_planning -f tests/return-planning-postgres.sql
-- Includes the fresh-database guard and v1/v2 regression suites before v3.
\set ON_ERROR_STOP on
\ir return-v2-postgres.sql
\ir ../supabase/manual/20261220_return_planning_v3.sql
BEGIN;
INSERT INTO public.universities(id,name) VALUES
('00000000-0000-4000-8000-000000000030','Planning university A'),
('00000000-0000-4000-8000-000000000031','Planning university B');
UPDATE public.profiles SET university_id='00000000-0000-4000-8000-000000000030' WHERE id='00000000-0000-4000-8000-000000000002';
UPDATE public.profiles SET university_id='00000000-0000-4000-8000-000000000031' WHERE id='00000000-0000-4000-8000-000000000003';
INSERT INTO public.ride_requests(id,student_id,date,status) VALUES
('00000000-0000-4000-8000-000000000060','00000000-0000-4000-8000-000000000002',(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date+1,'approved'),
('00000000-0000-4000-8000-000000000061','00000000-0000-4000-8000-000000000003',(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date+1,'approved');
INSERT INTO public.ride_request_timings(request_id,go_time,return_time) VALUES
('00000000-0000-4000-8000-000000000060','07:00','14:00'),
('00000000-0000-4000-8000-000000000061','07:00','14:00');
INSERT INTO public.rides(id,date,time,bus_id,route_type) VALUES
('00000000-0000-4000-8000-000000000040',(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date,'07:00','00000000-0000-4000-8000-000000000020','go');
INSERT INTO public.ride_students VALUES
('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000002'),
('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000003');
INSERT INTO public.return_preferences(student_id,service_date,expected_finish)
SELECT id,(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date,((clock_timestamp() AT TIME ZONE 'Asia/Damascus')+interval '1 minute')::time FROM public.profiles WHERE role='student';
INSERT INTO public.return_candidates(student_id,date,assigned) VALUES
('00000000-0000-4000-8000-000000000002',(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date,false);
SET LOCAL ROLE authenticated;
DO $test$
DECLARE actor uuid:='fb17df96-81ef-4b10-80d4-99521abf3e62'; a uuid:='00000000-0000-4000-8000-000000000002'; b uuid:='00000000-0000-4000-8000-000000000003';
    local_now timestamp:=clock_timestamp() AT TIME ZONE 'Asia/Damascus'; day date; body jsonb; response jsonb; pid uuid; today_plan uuid; before_balance numeric; before_count bigint; finish time;
BEGIN
    day:=local_now::date;
    PERFORM set_config('request.jwt.claim.sub',a::text,true);
    response:=public.uniride_return_planning_v3('return-finish-save',jsonb_build_object('date',day+1,'expected_finish','15:00'),'00000000-0000-4000-8000-000000000930');
    IF response->>'saved'<>'true' THEN RAISE EXCEPTION 'Preference acknowledgement missing'; END IF;
    PERFORM set_config('request.jwt.claim.sub',actor::text,true);
    SELECT balance INTO before_balance FROM public.wallets WHERE student_id=a;
    SELECT count(*) INTO before_count FROM public.wallet_transactions;
    body:=jsonb_build_object('date',day+1,'bus_id','00000000-0000-4000-8000-000000000020','time','15:00','students',jsonb_build_array(a,b),'stops','[]'::jsonb);
    response:=public.uniride_return_planning_v3('return-plan-save',body,'00000000-0000-4000-8000-000000000931');
    pid:=(response->>'plan_id')::uuid;
    IF response IS DISTINCT FROM public.uniride_return_planning_v3('return-plan-save',body,'00000000-0000-4000-8000-000000000931') THEN RAISE EXCEPTION 'Plan retry differs'; END IF;
    IF (SELECT count(*) FROM public.return_plan_members WHERE plan_id=pid AND active)<>2 THEN RAISE EXCEPTION 'Draft membership missing'; END IF;
    BEGIN
        PERFORM public.uniride_return_planning_v3('return-plan-save',body,'00000000-0000-4000-8000-000000000932');
        RAISE EXCEPTION 'TEST expected reservation refusal';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST expected reservation refusal' THEN RAISE; END IF; END;
    BEGIN
        PERFORM public.uniride_return_planning_v3('return-plan-dispatch',jsonb_build_object('plan_id',pid,'version',1,'students',jsonb_build_array(a)),'00000000-0000-4000-8000-000000000933');
        RAISE EXCEPTION 'TEST expected future dispatch refusal';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST expected future dispatch refusal' THEN RAISE; END IF; END;
    PERFORM public.uniride_return_planning_v3('return-plan-cancel',jsonb_build_object('plan_id',pid,'version',1),'00000000-0000-4000-8000-000000000934');
    IF EXISTS(SELECT 1 FROM public.return_plan_members WHERE plan_id=pid AND active) THEN RAISE EXCEPTION 'Cancellation retained reservation'; END IF;
    IF local_now::time>='23:40' THEN RAISE NOTICE 'PASS future planning; SKIP dispatch near midnight, rerun earlier.'; RETURN; END IF;
    body:=jsonb_build_object('date',day,'bus_id','00000000-0000-4000-8000-000000000020','time',GREATEST((local_now+interval '10 minutes')::time,'08:15'::time),'students',jsonb_build_array(a,b),'stops','[]'::jsonb);
    response:=public.uniride_return_planning_v3('return-plan-save',body,'00000000-0000-4000-8000-000000000935');
    today_plan:=(response->>'plan_id')::uuid;
    PERFORM set_config('request.jwt.claim.sub',a::text,true);
    finish:=(local_now+interval '2 minutes')::time;
    PERFORM public.uniride_return_planning_v3('return-finish-save',jsonb_build_object('date',day,'expected_finish',finish),'00000000-0000-4000-8000-000000000936');
    PERFORM set_config('request.jwt.claim.sub',actor::text,true);
    BEGIN
        PERFORM public.uniride_return_planning_v3('return-plan-dispatch',jsonb_build_object('plan_id',today_plan,'version',1,'students',jsonb_build_array(a)),'00000000-0000-4000-8000-000000000937');
        RAISE EXCEPTION 'TEST expected changed time refusal';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST expected changed time refusal' THEN RAISE; END IF; END;
    body:=body||jsonb_build_object('plan_id',today_plan,'version',1);
    PERFORM public.uniride_return_planning_v3('return-plan-save',body,'00000000-0000-4000-8000-000000000938');
    BEGIN
        PERFORM public.uniride_return_planning_v3('return-plan-dispatch',jsonb_build_object('plan_id',today_plan,'version',1,'students',jsonb_build_array(a)),'00000000-0000-4000-8000-000000000939');
        RAISE EXCEPTION 'TEST expected stale version refusal';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST expected stale version refusal' THEN RAISE; END IF; END;
    BEGIN
        PERFORM public.uniride_return_planning_v3('return-plan-dispatch',jsonb_build_object('plan_id',today_plan,'version',2,'students',jsonb_build_array(a,b)),'00000000-0000-4000-8000-000000000940');
        RAISE EXCEPTION 'TEST expected unconfirmed member refusal';
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST expected unconfirmed member refusal' THEN RAISE; END IF; END;
    response:=public.uniride_return_planning_v3('return-plan-dispatch',jsonb_build_object('plan_id',today_plan,'version',2,'students',jsonb_build_array(a)),'00000000-0000-4000-8000-000000000941');
    IF (response->>'assigned_count')::integer<>1 OR (response->>'remaining_count')::integer<>1 THEN RAISE EXCEPTION 'Partial dispatch counts wrong'; END IF;
    IF (SELECT count(*) FROM public.ride_students WHERE ride_id=(response->>'ride_id')::uuid)<>1 OR EXISTS(SELECT 1 FROM public.return_plan_members WHERE plan_id=today_plan AND active) THEN RAISE EXCEPTION 'Partial dispatch reservations/assignments wrong'; END IF;
    IF before_balance IS DISTINCT FROM (SELECT balance FROM public.wallets WHERE student_id=a) OR before_count<>(SELECT count(*) FROM public.wallet_transactions) THEN RAISE EXCEPTION 'Planning/dispatch changed finances'; END IF;
    RAISE NOTICE 'PASS preferences, reservations, future protection, changed-time/stale-version/unconfirmed refusal, partial dispatch and unchanged finances';
END;
$test$;
ROLLBACK;
