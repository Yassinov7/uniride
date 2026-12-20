-- Phase 1 only: run AFTER the already applied v1 migration, once, as postgres.
-- Does not rewrite historical rides, assignments, balances or transactions.
-- Coordinates deployment with new server routes. No automatic backfill.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '2min';
DO $guard$ BEGIN
    IF to_regprocedure('public.uniride_admin_action_v1(text,jsonb,uuid)') IS NULL THEN RAISE EXCEPTION 'Apply v1 first.'; END IF;
    IF to_regclass('public.ride_university_stops') IS NOT NULL THEN RAISE EXCEPTION 'Return v2 already exists; do not rerun.'; END IF;
END;
$guard$;

CREATE TABLE public.ride_university_stops (
    ride_id uuid NOT NULL REFERENCES public.rides(id) ON DELETE CASCADE,
    university_id uuid NOT NULL REFERENCES public.universities(id),
    position smallint NOT NULL CHECK (position BETWEEN 1 AND 100),
    eta time NOT NULL CHECK (eta < '24:00'::time),
    note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (ride_id, university_id), UNIQUE (ride_id, position)
);
ALTER TABLE public.ride_university_stops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ride_university_stops FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ride_university_stops TO authenticated;
CREATE POLICY stops_read ON public.ride_university_stops FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    OR EXISTS (SELECT 1 FROM public.ride_students WHERE ride_id = ride_university_stops.ride_id AND student_id = auth.uid())
);

-- Internal helper; only the validated transactional admin RPC may invoke it.
CREATE FUNCTION public.uniride_save_stops_v2(p_ride uuid, p_stops jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $stops$
DECLARE r public.rides%ROWTYPE; item jsonb; uid uuid; arrival time; previous time; idx integer := 0; seen uuid[] := ARRAY[]::uuid[];
BEGIN
    SELECT * INTO r FROM public.rides WHERE id = p_ride FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'الرحلة غير موجودة.'; END IF;
    IF r.date < (clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date THEN RAISE EXCEPTION 'لا يمكن تغيير تقديرات رحلة سابقة.'; END IF;
    IF jsonb_typeof(p_stops) IS DISTINCT FROM 'array' OR jsonb_array_length(p_stops) > 100 THEN RAISE EXCEPTION 'قائمة المواعيد غير صالحة.'; END IF;
    previous := r.time;
    -- Replacement is atomic: any later validation failure rolls back deletions.
    DELETE FROM public.ride_university_stops WHERE ride_id = p_ride;
    FOR item IN SELECT value FROM jsonb_array_elements(p_stops) LOOP
        uid := (item->>'university_id')::uuid; arrival := (item->>'eta')::time; idx := idx + 1;
        IF uid IS NULL OR uid = ANY(seen) OR arrival IS NULL OR arrival >= '24:00'::time OR arrival < previous OR length(COALESCE(item->>'note','')) > 200 THEN
            RAISE EXCEPTION 'المواعيد مرتبة بعد الانطلاق وفي اليوم نفسه، دون تكرار جامعة.';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.ride_students rs JOIN public.profiles p ON p.id = rs.student_id WHERE rs.ride_id = p_ride AND p.university_id = uid) THEN RAISE EXCEPTION 'الجامعة غير مرتبطة بطلاب الرحلة.'; END IF;
        INSERT INTO public.ride_university_stops(ride_id,university_id,position,eta,note) VALUES (p_ride,uid,idx,arrival,COALESCE(item->>'note',''));
        previous := arrival; seen := array_append(seen,uid);
    END LOOP;
END;
$stops$;
REVOKE ALL ON FUNCTION public.uniride_save_stops_v2(uuid,jsonb) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.uniride_confirm_return_v2(p_date date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $confirm$
DECLARE actor uuid := auth.uid(); local_now timestamp := clock_timestamp() AT TIME ZONE 'Asia/Damascus';
BEGIN
    IF actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = actor AND role = 'student') THEN RAISE EXCEPTION 'هذه العملية متاحة للطالب فقط.'; END IF;
    IF p_date IS DISTINCT FROM local_now::date THEN RAISE EXCEPTION 'تغيّر اليوم. حدّث الصفحة قبل التأكيد.'; END IF;
    PERFORM pg_advisory_xact_lock(19711219,1);
    local_now := clock_timestamp() AT TIME ZONE 'Asia/Damascus';
    IF p_date IS DISTINCT FROM local_now::date THEN RAISE EXCEPTION 'تغيّر اليوم. حدّث الصفحة قبل التأكيد.'; END IF;
    -- Same lock as trip creation/removal: retries and concurrent tabs stay safe.
    IF EXISTS (SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=p_date AND r.route_type='return') THEN RETURN jsonb_build_object('date',p_date,'confirmed',true); END IF;
    IF EXISTS (SELECT 1 FROM public.return_candidates WHERE student_id=actor AND date=p_date) THEN RETURN jsonb_build_object('date',p_date,'confirmed',true); END IF;
    IF local_now::time < '08:00' OR local_now::time >= '18:00' THEN RAISE EXCEPTION 'تأكيد انتهاء الدوام متاح من 8 صباحاً حتى قبل 6 مساءً بتوقيت دمشق.'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=p_date AND r.route_type='go') THEN RAISE EXCEPTION 'لا توجد رحلة ذهاب مسجّلة لك اليوم.'; END IF;
    INSERT INTO public.return_candidates(student_id,date,assigned) VALUES(actor,p_date,false);
    RETURN jsonb_build_object('date',p_date,'confirmed',true);
END;
$confirm$;
REVOKE ALL ON FUNCTION public.uniride_confirm_return_v2(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_confirm_return_v2(date) TO authenticated;
-- Existing permissive policies cannot bypass the validated confirmation RPC.
REVOKE INSERT,UPDATE,DELETE ON public.return_candidates FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.return_candidates TO authenticated;
-- v1's restrictive filter is retained; explicitly supply the matching permissive
-- policy so confirmation reads also work when no legacy permissive policy exists.
CREATE POLICY uniride_return_select_v2 ON public.return_candidates FOR SELECT TO authenticated USING (
    auth.uid() = student_id OR EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin')
);

CREATE OR REPLACE FUNCTION public.uniride_admin_action_v1(p_action text, p_payload jsonb, p_key uuid)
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
    clock_now timestamp;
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
    IF p_action IS NULL OR p_action NOT IN ('create-go','create-return','add-student','remove-student','transfer-student','adjust-wallet','delete-ride','update-ride','set-ride-stops') THEN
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
    clock_now := clock_timestamp() AT TIME ZONE 'Asia/Damascus';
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
        IF p_action = 'create-return' THEN
            IF ride_date <> clock_now::date THEN RAISE EXCEPTION 'إنشاء العودة متاح لليوم الحالي فقط.'; END IF;
            IF ride_time <= clock_now::time THEN RAISE EXCEPTION 'اختر موعد انطلاق لم يمر بعد بتوقيت دمشق.'; END IF;
            IF NOT EXISTS (SELECT 1 FROM public.buses WHERE id=bid AND capacity >= cardinality(student_ids)) THEN RAISE EXCEPTION 'عدد الطلاب يتجاوز سعة الباص.'; END IF;
            IF EXISTS (SELECT 1 FROM public.rides WHERE bus_id=bid AND date=ride_date AND route_type='return') THEN RAISE EXCEPTION 'الباص مستخدم بالفعل في عودة اليوم.'; END IF;
            IF EXISTS (SELECT 1 FROM unnest(student_ids) s WHERE NOT EXISTS (SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=s AND r.date=ride_date AND r.route_type='go')) THEN RAISE EXCEPTION 'أحد الطلاب لا يملك ذهاباً مسجّلاً لهذا اليوم.'; END IF;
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
        IF p_action = 'create-return' THEN PERFORM public.uniride_save_stops_v2(ride_ids[1], COALESCE(p_payload->'stops','[]'::jsonb)); END IF;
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
        IF ride.route_type = 'return' THEN
            IF COALESCE((p_payload->>'charge')::boolean,false) OR COALESCE((p_payload->>'refund')::boolean,false) THEN RAISE EXCEPTION 'العودة دون خصم أو استرداد مالي.'; END IF;
            IF p_action = 'add-student' THEN
                IF ride.date <> clock_now::date THEN RAISE EXCEPTION 'الإضافة متاحة لعودة اليوم فقط.'; END IF;
                IF NOT EXISTS (SELECT 1 FROM public.return_candidates WHERE student_id=sid AND date=ride.date AND assigned=false) OR NOT EXISTS (SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=sid AND r.date=ride.date AND r.route_type='go') THEN RAISE EXCEPTION 'الطالب غير جاهز للعودة اليوم.'; END IF;
                IF (SELECT count(*) FROM public.ride_students WHERE ride_students.ride_id=ride.id) >= (SELECT capacity FROM public.buses WHERE id=ride.bus_id) THEN RAISE EXCEPTION 'الباص ممتلئ.'; END IF;
            END IF;
        END IF;
        IF p_action = 'delete-ride' THEN
            IF EXISTS (SELECT 1 FROM public.ride_students WHERE ride_students.ride_id = ride.id) THEN
                RAISE EXCEPTION 'لا يمكن حذف رحلة تحتوي طلابًا';
            END IF;
            DELETE FROM public.rides WHERE id = ride.id;
        ELSIF p_action = 'update-ride' THEN
            IF p_payload->>'time' IS NULL OR p_payload->>'bus_id' IS NULL THEN RAISE EXCEPTION 'بيانات الرحلة غير صالحة'; END IF;
            IF (p_payload->>'time')::time >= '24:00'::time THEN RAISE EXCEPTION 'وقت الانطلاق غير صالح.'; END IF;
            IF EXISTS (SELECT 1 FROM public.ride_university_stops WHERE ride_university_stops.ride_id=ride.id AND eta < (p_payload->>'time')::time) THEN RAISE EXCEPTION 'يوجد وصول مقدّر قبل الانطلاق الجديد. عدّل مواعيد الجامعات أولاً.'; END IF;
            IF ride.route_type='return' THEN
                IF NOT EXISTS (SELECT 1 FROM public.buses WHERE id=(p_payload->>'bus_id')::uuid AND capacity >= (SELECT count(*) FROM public.ride_students WHERE ride_students.ride_id=ride.id)) THEN RAISE EXCEPTION 'سعة الباص الجديد غير كافية.'; END IF;
                IF EXISTS (SELECT 1 FROM public.rides WHERE id<>ride.id AND bus_id=(p_payload->>'bus_id')::uuid AND date=ride.date AND route_type='return') THEN RAISE EXCEPTION 'الباص مستخدم في عودة أخرى لليوم نفسه.'; END IF;
            END IF;
            UPDATE public.rides SET time = (p_payload->>'time')::time, bus_id = (p_payload->>'bus_id')::uuid WHERE id = ride.id;
        ELSIF p_action = 'set-ride-stops' THEN
            PERFORM public.uniride_save_stops_v2(ride.id, p_payload->'stops');
        ELSE
            IF sid IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = sid AND role = 'student') THEN RAISE EXCEPTION 'حساب الطالب غير صالح'; END IF;
            IF p_action = 'transfer-student' THEN
                SELECT * INTO target FROM public.rides WHERE id = (p_payload->>'to_ride_id')::uuid FOR UPDATE;
                IF NOT FOUND OR target.id = ride.id OR target.date <> ride.date OR target.route_type <> ride.route_type THEN
                    RAISE EXCEPTION 'الرحلة البديلة غير صالحة';
                END IF;
                IF target.route_type='return' AND (SELECT count(*) FROM public.ride_students WHERE ride_students.ride_id=target.id) >= (SELECT capacity FROM public.buses WHERE id=target.bus_id) THEN RAISE EXCEPTION 'باص العودة المستهدف ممتلئ.'; END IF;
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
NOTIFY pgrst, 'reload schema';
COMMIT;

