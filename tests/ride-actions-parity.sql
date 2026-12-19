-- Included by postgres-regression.sql, in the disposable fixture transaction only.
-- Business expectations were traced from HEAD 6c89f19 (legacy browser handlers).
-- This is a PostgreSQL test, not a JavaScript simulation of the SQL function.
SAVEPOINT ride_parity;

INSERT INTO public.wallets(student_id,balance)
VALUES ('00000000-0000-4000-8000-000000000003',5);
INSERT INTO public.ride_requests(student_id,date,status)
VALUES ('00000000-0000-4000-8000-000000000002','2030-01-22','approved');
INSERT INTO public.return_candidates(student_id,date,assigned)
VALUES ('00000000-0000-4000-8000-000000000002','2030-01-22',false);

CREATE FUNCTION pg_temp.assert_ride_case(ok boolean, label text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
    IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAILED: %', label; END IF;
    RAISE NOTICE 'PASS: %', label;
END $$;

-- Exercise RPC as the client DB role, not the table-owning postgres role.
SET LOCAL ROLE authenticated;
DO $$
DECLARE
    a uuid := '00000000-0000-4000-8000-000000000002';
    b uuid := '00000000-0000-4000-8000-000000000003';
    bus1 uuid := '00000000-0000-4000-8000-000000000020';
    bus2 uuid := '00000000-0000-4000-8000-000000000021';
    go_id uuid;
    return_id uuid;
    other_id uuid;
    empty_id uuid;
    result jsonb;
    payload jsonb;
    operation_key uuid;
    balance_before numeric;
    transactions_before bigint;
BEGIN
    SELECT balance INTO balance_before FROM public.wallets WHERE student_id=a;
    SELECT count(*) INTO transactions_before FROM public.wallet_transactions;
    payload := jsonb_build_object('date','2030-01-22','time','07:30','bus_id',bus1,'students',jsonb_build_array(a),'repeat',2);
    operation_key := gen_random_uuid();
    result := public.uniride_admin_action_v1('create-go',payload,operation_key);
    go_id := (result->'ride_ids'->>0)::uuid;
    PERFORM pg_temp.assert_ride_case(
        jsonb_array_length(result->'ride_ids')=2 AND
        (SELECT date FROM public.rides WHERE id=(result->'ride_ids'->>1)::uuid)='2030-01-29' AND
        (SELECT balance FROM public.wallets WHERE student_id=a)=balance_before-20 AND
        (SELECT count(*) FROM public.wallet_transactions)=transactions_before+2 AND
        EXISTS(SELECT 1 FROM public.ride_requests WHERE student_id=a AND date='2030-01-22' AND status='assigned'),
        'go: one current fare per week; future weeks need no existing request');
    BEGIN
        PERFORM public.uniride_admin_action_v1(NULL,jsonb_build_object('ride_id',go_id,'student_id',a),gen_random_uuid());
        RAISE EXCEPTION 'Expected missing-action rejection';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM='Expected missing-action rejection' THEN RAISE; END IF;
    END;
    PERFORM pg_temp.assert_ride_case(EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=go_id AND student_id=a),
        'NULL action cannot fall through into student removal');
    PERFORM public.uniride_admin_action_v1('create-go',payload,operation_key);
    PERFORM pg_temp.assert_ride_case((SELECT balance FROM public.wallets WHERE student_id=a)=balance_before-20,
        'retry of creation does not debit again');
    BEGIN
        PERFORM public.uniride_admin_action_v1('create-go',payload || '{"time":"08:00"}',operation_key);
        RAISE EXCEPTION 'Expected operation-key mismatch';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM='Expected operation-key mismatch' THEN RAISE; END IF;
    END;

    SELECT balance INTO balance_before FROM public.wallets WHERE student_id=a;
    SELECT count(*) INTO transactions_before FROM public.wallet_transactions;
    result := public.uniride_admin_action_v1('create-return',jsonb_build_object('date','2030-01-22','time','14:00','bus_id',bus1,'students',jsonb_build_array(a)),gen_random_uuid());
    return_id := (result->'ride_ids'->>0)::uuid;
    PERFORM pg_temp.assert_ride_case(
        (SELECT balance FROM public.wallets WHERE student_id=a)=balance_before AND
        (SELECT count(*) FROM public.wallet_transactions)=transactions_before AND
        EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=a AND date='2030-01-22' AND assigned),
        'return creation assigns candidates without another automatic charge');

    -- Add without charge, remove without refund: exactly the legacy checkbox rules.
    payload := jsonb_build_object('ride_id',go_id,'student_id',b,'charge',false);
    PERFORM public.uniride_admin_action_v1('add-student',payload,gen_random_uuid());
    PERFORM pg_temp.assert_ride_case((SELECT balance FROM public.wallets WHERE student_id=b)=5 AND
        EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=go_id AND student_id=b), 'add without charge');
    PERFORM public.uniride_admin_action_v1('remove-student',jsonb_build_object('ride_id',go_id,'student_id',b,'refund',false),gen_random_uuid());
    PERFORM pg_temp.assert_ride_case((SELECT balance FROM public.wallets WHERE student_id=b)=5 AND
        NOT EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=go_id AND student_id=b), 'remove without refund');

    -- Explicit charged addition and refund are independent options, as before.
    operation_key := gen_random_uuid();
    payload := jsonb_build_object('ride_id',go_id,'student_id',b,'charge',true);
    PERFORM public.uniride_admin_action_v1('add-student',payload,operation_key);
    PERFORM public.uniride_admin_action_v1('add-student',payload,operation_key);
    PERFORM pg_temp.assert_ride_case((SELECT balance FROM public.wallets WHERE student_id=b)=-5,
        'charged addition debits once on retry and preserves negative-balance support');
    operation_key := gen_random_uuid();
    payload := jsonb_build_object('ride_id',go_id,'student_id',b,'refund',true);
    PERFORM public.uniride_admin_action_v1('remove-student',payload,operation_key);
    PERFORM public.uniride_admin_action_v1('remove-student',payload,operation_key);
    PERFORM pg_temp.assert_ride_case((SELECT balance FROM public.wallets WHERE student_id=b)=5,
        'optional refund credits current fare once on retry');

    -- Produce another go trip using the same student's approved original day.
    PERFORM public.uniride_admin_action_v1('remove-student',jsonb_build_object('ride_id',go_id,'student_id',a,'refund',false),gen_random_uuid());
    PERFORM pg_temp.assert_ride_case(EXISTS(SELECT 1 FROM public.ride_requests WHERE student_id=a AND date='2030-01-22' AND status='approved'),
        'removing from go restores approved booking state');
    result := public.uniride_admin_action_v1('create-go',jsonb_build_object('date','2030-01-22','time','08:00','bus_id',bus2,'students',jsonb_build_array(a),'repeat',1),gen_random_uuid());
    other_id := (result->'ride_ids'->>0)::uuid;
    SELECT balance INTO balance_before FROM public.wallets WHERE student_id=a;
    SELECT count(*) INTO transactions_before FROM public.wallet_transactions;
    PERFORM public.uniride_admin_action_v1('transfer-student',jsonb_build_object('ride_id',other_id,'student_id',a,'to_ride_id',go_id),gen_random_uuid());
    PERFORM pg_temp.assert_ride_case(
        EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=go_id AND student_id=a) AND
        NOT EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=other_id AND student_id=a) AND
        (SELECT balance FROM public.wallets WHERE student_id=a)=balance_before AND
        (SELECT count(*) FROM public.wallet_transactions)=transactions_before AND
        EXISTS(SELECT 1 FROM public.ride_requests WHERE student_id=a AND date='2030-01-22' AND status='assigned'),
        'transfer preserves balance, financial history and assigned booking state');
    BEGIN
        PERFORM public.uniride_admin_action_v1('transfer-student',jsonb_build_object('ride_id',go_id,'student_id',a,'to_ride_id',return_id),gen_random_uuid());
        RAISE EXCEPTION 'Expected direction mismatch';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM='Expected direction mismatch' THEN RAISE; END IF;
    END;
    PERFORM pg_temp.assert_ride_case(EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=go_id AND student_id=a),
        'failed transfer preserves original assignment');

    -- Old UI allowed time/bus edits and only allowed deleting an empty ride.
    empty_id := other_id;
    PERFORM public.uniride_admin_action_v1('update-ride',jsonb_build_object('ride_id',empty_id,'time','08:45','bus_id',bus2),gen_random_uuid());
    PERFORM pg_temp.assert_ride_case(EXISTS(SELECT 1 FROM public.rides WHERE id=empty_id AND time='08:45' AND bus_id=bus2), 'time and bus update');
    BEGIN
        PERFORM public.uniride_admin_action_v1('delete-ride',jsonb_build_object('ride_id',go_id),gen_random_uuid());
        RAISE EXCEPTION 'Expected occupied-ride rejection';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM='Expected occupied-ride rejection' THEN RAISE; END IF;
    END;
    PERFORM public.uniride_admin_action_v1('delete-ride',jsonb_build_object('ride_id',empty_id),gen_random_uuid());
    PERFORM pg_temp.assert_ride_case(NOT EXISTS(SELECT 1 FROM public.rides WHERE id=empty_id) AND
        EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=go_id AND student_id=a), 'delete only empty rides');

    PERFORM public.uniride_admin_action_v1('remove-student',jsonb_build_object('ride_id',return_id,'student_id',a,'refund',false),gen_random_uuid());
    PERFORM pg_temp.assert_ride_case(EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=a AND date='2030-01-22' AND NOT assigned),
        'return removal restores candidate availability');
    PERFORM public.uniride_admin_action_v1('add-student',jsonb_build_object('ride_id',return_id,'student_id',a,'charge',false),gen_random_uuid());
    PERFORM pg_temp.assert_ride_case(EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=a AND date='2030-01-22' AND assigned),
        'return addition sets candidate assigned again');
END $$;
RESET ROLE;
ROLLBACK TO SAVEPOINT ride_parity;
RELEASE SAVEPOINT ride_parity;
