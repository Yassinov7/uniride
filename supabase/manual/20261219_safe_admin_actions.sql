-- Final installation revision after hosted metadata review, 20 December 2026.
-- Install ONCE, as postgres, in a coordinated app maintenance window.
-- This script has NOT been executed or integration-tested by the agent.
-- Schema only: no existing trips, balances, links or transactions are changed.
-- Deploy the new app with this migration: old clients' direct financial writes
-- will be rejected after the restrictive policies below are installed.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '2min';

-- Never overwrite an installed operation ledger or partially reuse an upgrade.
DO $installation$
BEGIN
    IF to_regclass('public.uniride_operation_keys_v1') IS NOT NULL OR
       to_regprocedure('public.uniride_admin_action_v1(text,jsonb,uuid)') IS NOT NULL THEN
        RAISE EXCEPTION 'UniRide v1 already exists. Stop and inspect; do not delete the ledger or rerun this installer.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles
        WHERE id = 'fb17df96-81ef-4b10-80d4-99521abf3e62'::uuid AND role = 'admin') THEN
        RAISE EXCEPTION 'The existing authorized financial operator is not an admin in this database.';
    END IF;
END;
$installation$;

-- Whole-table TRUNCATE is not governed by RLS. Keep trusted backend/owner
-- privileges intact while removing this unused privilege from client roles.
REVOKE TRUNCATE ON TABLE
    public.profiles, public.rides, public.ride_students, public.wallets,
    public.wallet_transactions, public.ride_requests, public.ride_request_timings,
    public.return_candidates, public.buses, public.locations, public.universities
FROM PUBLIC, anon, authenticated;

CREATE TABLE public.uniride_operation_keys_v1 (
    operation_key uuid PRIMARY KEY,
    actor_id uuid NOT NULL,
    action text NOT NULL,
    payload jsonb NOT NULL,
    result jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.uniride_operation_keys_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_operation_keys_v1 FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.uniride_admin_action_v1(p_action text, p_payload jsonb, p_key uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
    actor uuid := auth.uid();
    operation public.uniride_operation_keys_v1%ROWTYPE;
    ride public.rides%ROWTYPE;
    target public.rides%ROWTYPE;
    sid uuid;
    bid uuid;
    student_ids uuid[];
    ride_id uuid;
    ride_ids uuid[] := ARRAY[]::uuid[];
    ride_date date;
    ride_time time;
    fare numeric;
    amount numeric;
    current_balance numeric;
    repeats integer;
    i integer;
    affected integer;
    charge boolean;
    output jsonb;
BEGIN
    IF actor IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.id = actor AND p.role = 'admin'
    ) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
    IF p_key IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
        RAISE EXCEPTION 'طلب غير صالح';
    END IF;
    IF p_action IS NULL OR p_action NOT IN ('create-go','create-return','add-student','remove-student','transfer-student','adjust-wallet','delete-ride','update-ride') THEN
        RAISE EXCEPTION 'عملية غير مسموحة';
    END IF;
    -- Preserve the existing wallet-write policy's single authorized account.
    -- Do not silently grant every admin financial access during this upgrade.
    IF actor <> 'fb17df96-81ef-4b10-80d4-99521abf3e62'::uuid AND (
        p_action IN ('create-go','adjust-wallet') OR
        (p_action = 'add-student' AND COALESCE((p_payload->>'charge')::boolean,false)) OR
        (p_action = 'remove-student' AND COALESCE((p_payload->>'refund')::boolean,false))
    ) THEN RAISE EXCEPTION 'هذا الحساب غير مخوّل بتعديل الأرصدة'; END IF;

    -- Serialize these relatively infrequent admin operations. This also closes
    -- the duplicate assignment race across two different buses on the same day.
    PERFORM pg_advisory_xact_lock(19711219, 1);
    SELECT * INTO operation FROM public.uniride_operation_keys_v1 WHERE operation_key = p_key FOR UPDATE;
    IF FOUND THEN
        IF operation.actor_id <> actor OR operation.action <> p_action OR operation.payload <> p_payload THEN
            RAISE EXCEPTION 'معرّف العملية مستخدم لطلب مختلف';
        END IF;
        RETURN operation.result;
    END IF;
    INSERT INTO public.uniride_operation_keys_v1(operation_key, actor_id, action, payload)
    VALUES (p_key, actor, p_action, p_payload);

    IF p_action IN ('create-go', 'create-return') THEN
        ride_date := (p_payload->>'date')::date;
        ride_time := (p_payload->>'time')::time;
        bid := (p_payload->>'bus_id')::uuid;
        repeats := CASE WHEN p_action = 'create-go' THEN COALESCE((p_payload->>'repeat')::integer, 1) ELSE 1 END;
        IF repeats < 1 OR repeats > 4 OR ride_date IS NULL OR NOT isfinite(ride_date) OR ride_time IS NULL OR ride_time >= '24:00'::time OR bid IS NULL THEN
            RAISE EXCEPTION 'بيانات الرحلة غير صالحة';
        END IF;
        IF jsonb_typeof(p_payload->'students') IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'قائمة الطلاب غير صالحة';
        END IF;
        IF jsonb_array_length(p_payload->'students') NOT BETWEEN 1 AND 1000 THEN
            RAISE EXCEPTION 'قائمة الطلاب غير صالحة';
        END IF;
        SELECT array_agg(value::uuid) INTO student_ids FROM jsonb_array_elements_text(p_payload->'students');
        IF cardinality(student_ids) <> (SELECT count(DISTINCT x) FROM unnest(student_ids) x) THEN
            RAISE EXCEPTION 'قائمة الطلاب تحتوي تكرارًا';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.buses WHERE id = bid) THEN RAISE EXCEPTION 'الباص غير موجود'; END IF;
        IF EXISTS (SELECT 1 FROM unnest(student_ids) s WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = s AND p.role = 'student')) THEN
            RAISE EXCEPTION 'تحتوي القائمة حسابًا غير صالح';
        END IF;
        FOR i IN 0..repeats-1 LOOP
            IF EXISTS (SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id = rs.ride_id
                WHERE rs.student_id = ANY(student_ids) AND r.date = ride_date + i * 7
                AND r.route_type = CASE WHEN p_action = 'create-go' THEN 'go' ELSE 'return' END) THEN
                RAISE EXCEPTION 'أحد الطلاب معيّن مسبقًا في رحلة لهذا اليوم والنوع؛ حدّث القائمة';
            END IF;
            INSERT INTO public.rides(date, time, bus_id, route_type)
            VALUES (ride_date + i * 7, ride_time, bid, CASE WHEN p_action = 'create-go' THEN 'go' ELSE 'return' END)
            RETURNING id INTO ride_id;
            ride_ids := array_append(ride_ids, ride_id);
            FOREACH sid IN ARRAY student_ids LOOP
                IF p_action = 'create-return' AND NOT EXISTS (SELECT 1 FROM public.return_candidates c
                    WHERE c.student_id = sid AND c.date = ride_date AND c.assigned = false) THEN
                    RAISE EXCEPTION 'أحد الطلاب غير متاح لرحلة العودة';
                END IF;
                IF p_action = 'create-go' THEN
                    -- Preserve weekly repeat: future weeks need not already have
                    -- requests, but the first selected date must be approved.
                    IF i = 0 AND NOT EXISTS (SELECT 1 FROM public.ride_requests q WHERE q.student_id = sid AND q.date = ride_date AND q.status = 'approved') THEN
                        RAISE EXCEPTION 'أحد الطلبات لم يعد معتمدًا؛ حدّث القائمة';
                    END IF;
                    SELECT l.fare INTO fare FROM public.profiles p JOIN public.locations l ON l.id = p.location_id WHERE p.id = sid;
                    IF fare IS NULL OR fare < 0 OR fare::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'أجرة الطالب غير صالحة'; END IF;
                    SELECT w.balance INTO current_balance FROM public.wallets w WHERE w.student_id = sid FOR UPDATE;
                    IF NOT FOUND THEN RAISE EXCEPTION 'محفظة أحد الطلاب غير موجودة'; END IF;
                    UPDATE public.wallets SET balance = balance - fare WHERE student_id = sid;
                    INSERT INTO public.wallet_transactions(student_id, amount, description, created_by)
                    VALUES (sid, -fare, 'رحلة ذهاب/عودة', actor);
                    UPDATE public.ride_requests SET status = 'assigned' WHERE student_id = sid AND date = ride_date + i * 7;
                ELSE
                    UPDATE public.return_candidates SET assigned = true WHERE student_id = sid AND date = ride_date;
                END IF;
                INSERT INTO public.ride_students(ride_id, student_id) VALUES (ride_id, sid);
            END LOOP;
        END LOOP;
        output := jsonb_build_object('ride_ids', ride_ids);

    ELSIF p_action = 'adjust-wallet' THEN
        sid := (p_payload->>'student_id')::uuid;
        amount := (p_payload->>'amount')::numeric;
        IF sid IS NULL OR amount IS NULL OR amount = 0 OR amount::text IN ('NaN','Infinity','-Infinity') OR abs(amount) > 1000000000 THEN
            RAISE EXCEPTION 'المبلغ غير صالح';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = sid AND role <> 'admin') THEN RAISE EXCEPTION 'حساب الطالب غير صالح'; END IF;
        UPDATE public.wallets SET balance = balance + amount WHERE student_id = sid RETURNING balance INTO current_balance;
        IF NOT FOUND THEN RAISE EXCEPTION 'المحفظة غير موجودة'; END IF;
        INSERT INTO public.wallet_transactions(student_id, amount, description, created_by)
        VALUES (sid, amount, left(COALESCE(p_payload->>'description',''), 500), actor);
        output := jsonb_build_object('balance', current_balance);

    ELSE
        SELECT * INTO ride FROM public.rides WHERE id = (p_payload->>'ride_id')::uuid FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'الرحلة غير موجودة'; END IF;
        sid := (p_payload->>'student_id')::uuid;
        IF p_action = 'delete-ride' THEN
            IF EXISTS (SELECT 1 FROM public.ride_students WHERE ride_students.ride_id = ride.id) THEN
                RAISE EXCEPTION 'لا يمكن حذف رحلة تحتوي طلابًا';
            END IF;
            DELETE FROM public.rides WHERE id = ride.id;
        ELSIF p_action = 'update-ride' THEN
            IF p_payload->>'time' IS NULL OR p_payload->>'bus_id' IS NULL THEN RAISE EXCEPTION 'بيانات الرحلة غير صالحة'; END IF;
            UPDATE public.rides SET time = (p_payload->>'time')::time, bus_id = (p_payload->>'bus_id')::uuid WHERE id = ride.id;
        ELSE
            IF sid IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = sid AND role = 'student') THEN RAISE EXCEPTION 'حساب الطالب غير صالح'; END IF;
            IF p_action = 'transfer-student' THEN
                SELECT * INTO target FROM public.rides WHERE id = (p_payload->>'to_ride_id')::uuid FOR UPDATE;
                IF NOT FOUND OR target.id = ride.id OR target.date <> ride.date OR target.route_type <> ride.route_type THEN
                    RAISE EXCEPTION 'الرحلة البديلة غير صالحة';
                END IF;
                UPDATE public.ride_students SET ride_id = target.id WHERE ride_students.ride_id = ride.id AND student_id = sid;
                GET DIAGNOSTICS affected = ROW_COUNT;
                IF affected <> 1 THEN RAISE EXCEPTION 'الطالب غير موجود في الرحلة'; END IF;
            ELSE
                charge := COALESCE((p_payload->>'charge')::boolean, false);
                IF p_action = 'add-student' THEN
                    IF EXISTS (SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id = rs.ride_id
                        WHERE rs.student_id = sid AND r.date = ride.date AND r.route_type = ride.route_type) THEN
                        RAISE EXCEPTION 'الطالب معيّن مسبقًا في رحلة لهذا اليوم والنوع';
                    END IF;
                    INSERT INTO public.ride_students(ride_id, student_id) VALUES (ride.id, sid);
                ELSE
                    DELETE FROM public.ride_students WHERE ride_students.ride_id = ride.id AND student_id = sid;
                    GET DIAGNOSTICS affected = ROW_COUNT;
                    IF affected <> 1 THEN RAISE EXCEPTION 'الطالب غير موجود في الرحلة'; END IF;
                    charge := COALESCE((p_payload->>'refund')::boolean, false);
                END IF;
                IF charge THEN
                    -- Legacy records do not link charges to rides. Preserve the
                    -- existing explicit admin refund choice and current fare;
                    -- never infer or automatically repair historical payments.
                    SELECT l.fare INTO fare FROM public.profiles p JOIN public.locations l ON l.id = p.location_id WHERE p.id = sid;
                    IF fare IS NULL OR fare < 0 OR fare::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'أجرة الطالب غير صالحة'; END IF;
                    amount := CASE WHEN p_action = 'add-student' THEN -fare ELSE fare END;
                    UPDATE public.wallets SET balance = balance + amount WHERE student_id = sid;
                    IF NOT FOUND THEN RAISE EXCEPTION 'المحفظة غير موجودة'; END IF;
                    INSERT INTO public.wallet_transactions(student_id, amount, description, created_by)
                    VALUES (sid, amount, CASE WHEN p_action = 'add-student' THEN 'خصم بعد إضافة الطالب الى الرحلة' ELSE 'إستعادة الرصيد بعد إزالة من الرحلة' END, actor);
                END IF;
                IF ride.route_type = 'go' THEN
                    UPDATE public.ride_requests SET status = CASE WHEN p_action = 'add-student' THEN 'assigned' ELSE 'approved' END
                    WHERE student_id = sid AND date = ride.date;
                ELSE
                    UPDATE public.return_candidates SET assigned = (p_action = 'add-student') WHERE student_id = sid AND date = ride.date;
                END IF;
            END IF;
        END IF;
        output := jsonb_build_object('ride_id', ride.id);
    END IF;

    UPDATE public.uniride_operation_keys_v1 SET result = output WHERE operation_key = p_key;
    RETURN output;
END;
$function$;
REVOKE ALL ON FUNCTION public.uniride_admin_action_v1(text,jsonb,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.uniride_admin_action_v1(text,jsonb,uuid) TO authenticated;

-- These restrictive policies compose with existing policies; none are dropped.
-- The verified SECURITY DEFINER function performs the authorized writes.
-- Installation requires the function owner to own/bypass RLS on these tables.
CREATE POLICY uniride_rpc_insert_v1 ON public.rides AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (false);
CREATE POLICY uniride_rpc_update_v1 ON public.rides AS RESTRICTIVE FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY uniride_rpc_delete_v1 ON public.rides AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (false);
CREATE POLICY uniride_rpc_insert_v1 ON public.ride_students AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (false);
CREATE POLICY uniride_rpc_update_v1 ON public.ride_students AS RESTRICTIVE FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY uniride_rpc_delete_v1 ON public.ride_students AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (false);
CREATE POLICY uniride_rpc_insert_v1 ON public.wallet_transactions AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (false);
CREATE POLICY uniride_rpc_update_v1 ON public.wallet_transactions AS RESTRICTIVE FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY uniride_rpc_delete_v1 ON public.wallet_transactions AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (false);
CREATE POLICY uniride_rpc_update_v1 ON public.wallets AS RESTRICTIVE FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY uniride_rpc_delete_v1 ON public.wallets AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (false);

-- Limit broad existing SELECT policies without changing their definitions.
CREATE POLICY uniride_wallet_read_v1 ON public.wallets AS RESTRICTIVE FOR SELECT TO anon, authenticated
USING (auth.uid() = student_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));
CREATE POLICY uniride_link_read_v1 ON public.ride_students AS RESTRICTIVE FOR SELECT TO anon, authenticated
USING (auth.uid() = student_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));
CREATE POLICY uniride_return_read_v1 ON public.return_candidates AS RESTRICTIVE FOR SELECT TO anon, authenticated
USING (auth.uid() = student_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));

CREATE POLICY uniride_ride_read_v1 ON public.rides AS RESTRICTIVE FOR SELECT TO anon, authenticated
USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    OR EXISTS (SELECT 1 FROM public.ride_students rs WHERE rs.ride_id = rides.id AND rs.student_id = auth.uid()));

-- A user must not create an initial wallet with an arbitrary balance.
CREATE POLICY uniride_wallet_initial_v1 ON public.wallets AS RESTRICTIVE FOR INSERT TO anon, authenticated
WITH CHECK (auth.uid() = student_id AND balance = 0);

-- Prevent direct REST updates to role even if an existing own-profile RLS
-- policy permits updating the profile. Table UPDATE grants otherwise override
-- a column-only revoke. Preserve existing notification token updates as well.
REVOKE UPDATE ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (id, role, created_at) ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT UPDATE (full_name, gender, phone, university_id, location_id, fcm_token) ON public.profiles TO authenticated;
CREATE POLICY uniride_profile_initial_v1 ON public.profiles AS RESTRICTIVE FOR INSERT TO anon, authenticated
WITH CHECK (id = auth.uid() AND role = 'student');
CREATE POLICY uniride_profile_delete_v1 ON public.profiles AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (false);

-- Deliver the notification only after this transaction commits, so PostgREST
-- discovers the new RPC without restarting the project.
NOTIFY pgrst, 'reload schema';
COMMIT;
