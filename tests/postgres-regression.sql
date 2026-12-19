-- RUN ONLY against a fresh disposable local PostgreSQL database.
-- Example: psql -X -v ON_ERROR_STOP=1 -d uniride_test_local -f tests/postgres-regression.sql
-- Never point this script at the production Supabase project.
\set ON_ERROR_STOP on
DO $$ BEGIN
    IF current_database() !~ '^uniride_test_' OR
        EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public') THEN
        RAISE EXCEPTION 'Requires a fresh empty uniride_test_* database';
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth, public TO anon, authenticated;

CREATE TABLE public.profiles(id uuid PRIMARY KEY, role text, full_name text, gender text, phone text, university_id uuid, location_id integer, created_at timestamptz DEFAULT now(), fcm_token text);
CREATE TABLE public.locations(id integer PRIMARY KEY, name text, fare numeric NOT NULL);
CREATE TABLE public.buses(id uuid PRIMARY KEY, name text, capacity integer NOT NULL DEFAULT 40, driver_name text);
CREATE TABLE public.rides(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), date date NOT NULL, time time NOT NULL, bus_id uuid NOT NULL REFERENCES public.buses ON DELETE CASCADE, route_type text NOT NULL CHECK(route_type IN ('go','return')), created_at timestamptz DEFAULT now(), UNIQUE(bus_id,date,route_type));
CREATE TABLE public.ride_students(ride_id uuid REFERENCES public.rides ON DELETE CASCADE, student_id uuid REFERENCES public.profiles, PRIMARY KEY(ride_id,student_id));
CREATE TABLE public.ride_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), student_id uuid REFERENCES public.profiles, date date, status text, group_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE public.return_candidates(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), student_id uuid REFERENCES public.profiles, date date, assigned boolean DEFAULT false);
CREATE TABLE public.wallets(student_id uuid PRIMARY KEY REFERENCES public.profiles, balance numeric NOT NULL DEFAULT 0);
CREATE TABLE public.wallet_transactions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), student_id uuid REFERENCES public.profiles, amount numeric NOT NULL, description text, created_at timestamptz DEFAULT now(), created_by uuid REFERENCES public.profiles);
CREATE TABLE public.universities(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, working_days text[] DEFAULT '{}', created_at timestamptz DEFAULT now());
CREATE TABLE public.ride_request_timings(request_id uuid PRIMARY KEY REFERENCES public.ride_requests ON DELETE CASCADE, go_time time NOT NULL, return_time time NOT NULL, created_at timestamptz DEFAULT now());

INSERT INTO public.locations VALUES (10,'Test location',10);
INSERT INTO public.buses(id,name) VALUES ('00000000-0000-4000-8000-000000000020','Test bus'),('00000000-0000-4000-8000-000000000021','Other bus');
INSERT INTO public.profiles(id,role,full_name,location_id) VALUES
('fb17df96-81ef-4b10-80d4-99521abf3e62','admin','Test admin',NULL),
('00000000-0000-4000-8000-000000000002','student','Student A',10),
('00000000-0000-4000-8000-000000000003','student','Student B',10);
INSERT INTO public.wallets VALUES ('00000000-0000-4000-8000-000000000002',100);
INSERT INTO public.ride_requests(student_id,date,status,group_id) VALUES
('00000000-0000-4000-8000-000000000002','2030-01-01','approved',gen_random_uuid()),
('00000000-0000-4000-8000-000000000003','2030-01-01','approved',gen_random_uuid());

-- Deliberately permissive baseline verifies restrictive policies compose with it.
DO $$ DECLARE t text; BEGIN
    FOREACH t IN ARRAY ARRAY['profiles','rides','ride_students','ride_requests','return_candidates','wallets','wallet_transactions'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
        EXECUTE format('CREATE POLICY baseline ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',t);
    END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT TRUNCATE ON ALL TABLES IN SCHEMA public TO anon, authenticated;
CREATE TEMP TABLE baseline AS SELECT
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.rides t) rides,
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY ride_id,student_id) FROM public.ride_students t) links,
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY student_id) FROM public.wallets t) wallets,
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.wallet_transactions t) transactions,
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.profiles t) profiles,
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.ride_requests t) requests;

\ir ../supabase/manual/20261219_safe_admin_actions.sql

DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_tables t CROSS JOIN (VALUES ('anon'),('authenticated')) AS client(role_name)
        WHERE t.schemaname='public' AND has_table_privilege(client.role_name, format('%I.%I',t.schemaname,t.tablename), 'TRUNCATE')) THEN
        RAISE EXCEPTION 'Client retains TRUNCATE despite RLS';
    END IF;
    IF NOT has_column_privilege('authenticated','public.profiles','fcm_token','UPDATE') OR
       has_column_privilege('authenticated','public.profiles','role','UPDATE') OR
       has_column_privilege('authenticated','public.profiles','id','UPDATE') OR
       has_column_privilege('authenticated','public.profiles','created_at','UPDATE') THEN
        RAISE EXCEPTION 'Profile column grants broke token updates or exposed immutable fields';
    END IF;
    IF EXISTS (SELECT 1 FROM baseline b WHERE
        b.rides IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.rides t) OR
        b.links IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(t) ORDER BY ride_id,student_id) FROM public.ride_students t) OR
        b.wallets IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(t) ORDER BY student_id) FROM public.wallets t) OR
        b.transactions IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.wallet_transactions t) OR
        b.profiles IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.profiles t) OR
        b.requests IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.ride_requests t)) THEN
        RAISE EXCEPTION 'Migration changed existing data';
    END IF;
END $$;

BEGIN;
SELECT set_config('request.jwt.claim.sub','fb17df96-81ef-4b10-80d4-99521abf3e62',true);
DO $$ DECLARE result jsonb; body jsonb; before_balance numeric; BEGIN
    body := '{"date":"2030-01-01","time":"07:30","bus_id":"00000000-0000-4000-8000-000000000020","students":["00000000-0000-4000-8000-000000000002"],"repeat":1}';
    result := public.uniride_admin_action_v1('create-go',body,'00000000-0000-4000-8000-000000000100');
    PERFORM public.uniride_admin_action_v1('create-go',body,'00000000-0000-4000-8000-000000000100');
    IF (SELECT balance FROM public.wallets WHERE student_id='00000000-0000-4000-8000-000000000002') <> 90 OR
        (SELECT count(*) FROM public.rides) <> 1 OR (SELECT count(*) FROM public.wallet_transactions) <> 1 THEN
        RAISE EXCEPTION 'Idempotency or charging failed';
    END IF;

    -- Partial failure after a prior student's successful debit must roll back
    -- every row, including the operation key and new trip.
    body := '{"date":"2030-01-08","time":"07:30","bus_id":"00000000-0000-4000-8000-000000000020","students":["00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000003"],"repeat":1}';
    INSERT INTO public.ride_requests(student_id,date,status) VALUES
      ('00000000-0000-4000-8000-000000000002','2030-01-08','approved'),
      ('00000000-0000-4000-8000-000000000003','2030-01-08','approved');
    BEGIN
        PERFORM public.uniride_admin_action_v1('create-go',body,'00000000-0000-4000-8000-000000000101');
        RAISE EXCEPTION 'Expected missing-wallet rejection';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM = 'Expected missing-wallet rejection' THEN RAISE; END IF;
    END;
    IF (SELECT balance FROM public.wallets WHERE student_id='00000000-0000-4000-8000-000000000002') <> 90 OR
        (SELECT count(*) FROM public.rides) <> 1 OR (SELECT count(*) FROM public.wallet_transactions) <> 1 OR
        EXISTS(SELECT 1 FROM public.uniride_operation_keys_v1 WHERE operation_key='00000000-0000-4000-8000-000000000101') THEN
        RAISE EXCEPTION 'Partial financial write escaped rollback';
    END IF;

    body := '{"student_id":"00000000-0000-4000-8000-000000000002","amount":20,"description":"Test adjustment"}';
    PERFORM public.uniride_admin_action_v1('adjust-wallet',body,'00000000-0000-4000-8000-000000000102');
    PERFORM public.uniride_admin_action_v1('adjust-wallet',body,'00000000-0000-4000-8000-000000000102');
    IF (SELECT balance FROM public.wallets WHERE student_id='00000000-0000-4000-8000-000000000002') <> 110 THEN
        RAISE EXCEPTION 'Repeated adjustment applied twice';
    END IF;
END $$;

\ir ride-actions-parity.sql

SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
    UPDATE public.profiles SET fcm_token='fictional-notification-token', full_name='Updated student' WHERE id=auth.uid();
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid() AND fcm_token='fictional-notification-token') THEN
        RAISE EXCEPTION 'Own notification token update is broken';
    END IF;
    IF (SELECT count(*) FROM public.wallets) <> 0 OR (SELECT count(*) FROM public.ride_students) <> 0 THEN
        RAISE EXCEPTION 'Student can read another student financial or assignment data';
    END IF;
    BEGIN
        UPDATE public.profiles SET role='admin' WHERE id=auth.uid();
        RAISE EXCEPTION 'Role escalation allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        INSERT INTO public.wallets(student_id,balance) VALUES (auth.uid(),999);
        RAISE EXCEPTION 'Arbitrary initial balance allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.uniride_admin_action_v1('adjust-wallet','{}','00000000-0000-4000-8000-000000000103');
        RAISE EXCEPTION 'Student invoked admin RPC';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM = 'Student invoked admin RPC' THEN RAISE; END IF;
    END;
END $$;
RESET ROLE;
ROLLBACK;
\echo 'PostgreSQL regression checks passed. Test actions were rolled back; fixture DB is disposable.'
