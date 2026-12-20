-- NEW migration; v1 and v2 must already be applied. Never rerun those files.
-- No publication, scheduling jobs, balance changes or historical data backfill.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='2min';
DO $guard$ BEGIN
    IF to_regprocedure('public.uniride_confirm_return_v2(date)') IS NULL OR to_regclass('public.ride_university_stops') IS NULL THEN RAISE EXCEPTION 'Apply return v2 first.'; END IF;
    IF to_regclass('public.return_plans') IS NOT NULL THEN RAISE EXCEPTION 'Planning v3 already exists. Stop; do not rerun.'; END IF;
END; $guard$;

CREATE TABLE public.return_preferences (
    student_id uuid NOT NULL REFERENCES public.profiles(id),
    service_date date NOT NULL,
    expected_finish time NOT NULL CHECK(expected_finish<'24:00'::time),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(student_id,service_date)
);
CREATE TABLE public.return_plans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_date date NOT NULL,
    bus_id uuid NOT NULL REFERENCES public.buses(id),
    departure time NOT NULL CHECK(departure<'24:00'::time),
    stops jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(stops)='array'),
    status text NOT NULL DEFAULT 'draft' CHECK(status IN('draft','cancelled','dispatched')),
    version integer NOT NULL DEFAULT 1,
    ride_id uuid REFERENCES public.rides(id) ON DELETE SET NULL,
    created_by uuid NOT NULL REFERENCES public.profiles(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX return_plan_bus_day_v3 ON public.return_plans(service_date,bus_id) WHERE status='draft';
CREATE TABLE public.return_plan_members (
    plan_id uuid NOT NULL REFERENCES public.return_plans(id),
    student_id uuid NOT NULL REFERENCES public.profiles(id),
    service_date date NOT NULL,
    expected_finish time NOT NULL CHECK(expected_finish<'24:00'::time),
    university_id uuid REFERENCES public.universities(id),
    active boolean NOT NULL DEFAULT true,
    included boolean NOT NULL DEFAULT true,
    assigned boolean NOT NULL DEFAULT false,
    PRIMARY KEY(plan_id,student_id)
);
CREATE UNIQUE INDEX return_plan_student_day_v3 ON public.return_plan_members(student_id,service_date) WHERE active;
ALTER TABLE public.return_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_plan_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.return_preferences,public.return_plans,public.return_plan_members FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.return_preferences,public.return_plans,public.return_plan_members TO authenticated;
CREATE POLICY preferences_read_v3 ON public.return_preferences FOR SELECT TO authenticated USING(student_id=auth.uid() OR EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin'));
CREATE POLICY plan_members_read_v3 ON public.return_plan_members FOR SELECT TO authenticated USING(student_id=auth.uid() OR EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin'));
CREATE POLICY plans_read_v3 ON public.return_plans FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') OR EXISTS(SELECT 1 FROM public.return_plan_members WHERE plan_id=return_plans.id AND student_id=auth.uid() AND active));

-- Internal helpers. Deliberately unavailable as arbitrary-student RPCs.
CREATE FUNCTION public.uniride_expected_finish_v3(p_student uuid,p_date date) RETURNS time
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $finish$
    SELECT COALESCE(
        (SELECT expected_finish FROM public.return_preferences WHERE student_id=p_student AND service_date=p_date),
        (SELECT t.return_time FROM public.ride_requests q JOIN public.ride_request_timings t ON t.request_id=q.id
         WHERE q.student_id=p_student AND q.date=p_date AND q.status IN('approved','assigned') AND t.return_time IS NOT NULL
         ORDER BY q.created_at DESC NULLS LAST,q.id DESC LIMIT 1)
    );
$finish$;
CREATE FUNCTION public.uniride_plan_eligible_v3(p_student uuid,p_date date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $eligible$
    SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_student AND role='student') AND (
       EXISTS(SELECT 1 FROM public.ride_requests WHERE student_id=p_student AND date=p_date AND status IN('approved','assigned'))
       OR EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=p_student AND r.date=p_date AND r.route_type='go')
    );
$eligible$;
REVOKE ALL ON FUNCTION public.uniride_expected_finish_v3(uuid,date),public.uniride_plan_eligible_v3(uuid,date) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.uniride_return_planning_v3(p_action text,p_payload jsonb,p_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $planning$
DECLARE actor uuid:=auth.uid(); local_day date; role_name text; operation public.uniride_operation_keys_v1%ROWTYPE;
    plan public.return_plans%ROWTYPE; pid uuid; day date; bid uuid; depart time; ids uuid[]; sid uuid; uid uuid;
    finish time; arrival time; previous time; item jsonb; v_stops jsonb; selected_stops jsonb; output jsonb; trip uuid; capacity integer;
BEGIN
    SELECT role INTO role_name FROM public.profiles WHERE id=actor;
    IF actor IS NULL OR role_name IS NULL OR role_name NOT IN('admin','student') OR p_key IS NULL OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'طلب غير صالح أو غير مسموح.'; END IF;
    IF p_action IS NULL OR p_action NOT IN('return-finish-save','return-plan-save','return-plan-cancel','return-plan-dispatch') THEN RAISE EXCEPTION 'عملية التخطيط غير معروفة.'; END IF;
    IF (p_action='return-finish-save' AND role_name<>'student') OR (p_action<>'return-finish-save' AND role_name<>'admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
    PERFORM pg_advisory_xact_lock(19711219,1);
    local_day:=(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date;
    SELECT * INTO operation FROM public.uniride_operation_keys_v1 WHERE operation_key=p_key FOR UPDATE;
    IF FOUND THEN
        IF operation.actor_id<>actor OR operation.action<>p_action OR operation.payload<>p_payload THEN RAISE EXCEPTION 'معرّف العملية مستخدم لطلب مختلف.'; END IF;
        RETURN operation.result;
    END IF;
    INSERT INTO public.uniride_operation_keys_v1(operation_key,actor_id,action,payload) VALUES(p_key,actor,p_action,p_payload);
    IF p_action='return-finish-save' THEN
        IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('date','expected_finish')) THEN RAISE EXCEPTION 'حقول غير مسموحة.'; END IF;
        day:=(p_payload->>'date')::date; finish:=(p_payload->>'expected_finish')::time;
        IF day IS NULL OR day<local_day OR day>local_day+30 OR finish IS NULL OR finish>='24:00'::time THEN RAISE EXCEPTION 'حدد يوماً خلال الثلاثين يوماً القادمة ووقتاً صالحاً.'; END IF;
        IF NOT public.uniride_plan_eligible_v3(actor,day) THEN RAISE EXCEPTION 'لا يوجد حجز موافق عليه أو ذهاب مسجّل لهذا اليوم.'; END IF;
        IF EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=day AND r.route_type='return') THEN RAISE EXCEPTION 'تم توزيعك على عودة هذا اليوم؛ تواصل مع المشرف للتغيير.'; END IF;
        INSERT INTO public.return_preferences(student_id,service_date,expected_finish) VALUES(actor,day,finish)
        ON CONFLICT(student_id,service_date) DO UPDATE SET expected_finish=EXCLUDED.expected_finish,updated_at=now()
        WHERE return_preferences.expected_finish IS DISTINCT FROM EXCLUDED.expected_finish;
        output:=jsonb_build_object('date',day,'expected_finish',finish,'saved',true);
    ELSE
        pid:=(p_payload->>'plan_id')::uuid;
        IF pid IS NOT NULL THEN
            SELECT * INTO plan FROM public.return_plans WHERE id=pid FOR UPDATE;
            IF NOT FOUND OR plan.status<>'draft' OR plan.version IS DISTINCT FROM (p_payload->>'version')::integer THEN RAISE EXCEPTION 'تغيّرت الخطة أو لم تعد مسودة. حدّث القائمة.'; END IF;
        ELSIF p_action<>'return-plan-save' THEN RAISE EXCEPTION 'اختر خطة صالحة.';
        END IF;
        IF p_action='return-plan-save' THEN
            day:=(p_payload->>'date')::date; bid:=(p_payload->>'bus_id')::uuid; depart:=(p_payload->>'time')::time; v_stops:=p_payload->'stops';
            IF day IS NULL OR day<local_day OR day>local_day+30 OR depart IS NULL OR depart>='24:00'::time OR bid IS NULL THEN RAISE EXCEPTION 'بيانات الخطة أو اليوم غير صالحة.'; END IF;
            IF depart<='08:00'::time THEN RAISE EXCEPTION 'اختر انطلاقاً بعد 8 صباحاً، حين يفتح تأكيد انتهاء الدوام.'; END IF;
            IF pid IS NOT NULL AND day<>plan.service_date THEN RAISE EXCEPTION 'لا يمكن تغيير تاريخ الخطة؛ ألغها وأنشئ أخرى.'; END IF;
            IF jsonb_typeof(p_payload->'students') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'students') NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'اختر الطلاب.'; END IF;
            SELECT array_agg(value::uuid) INTO ids FROM jsonb_array_elements_text(p_payload->'students');
            IF cardinality(ids)<>(SELECT count(DISTINCT value) FROM unnest(ids) value) THEN RAISE EXCEPTION 'لا تكرر طالباً في الخطة.'; END IF;
            PERFORM p.id FROM public.profiles p WHERE p.id=ANY(ids) ORDER BY p.id FOR SHARE;
            SELECT b.capacity INTO capacity FROM public.buses b WHERE b.id=bid FOR SHARE;
            IF capacity IS NULL OR cardinality(ids)>capacity THEN RAISE EXCEPTION 'عدد الطلاب يتجاوز سعة الباص.'; END IF;
            IF EXISTS(SELECT 1 FROM public.rides WHERE bus_id=bid AND date=day AND route_type='return') OR EXISTS(SELECT 1 FROM public.return_plans WHERE bus_id=bid AND service_date=day AND status='draft' AND id IS DISTINCT FROM pid) THEN RAISE EXCEPTION 'الباص مستخدم أو محجوز لخطة أخرى في اليوم نفسه.'; END IF;
            IF EXISTS(SELECT 1 FROM public.return_plan_members WHERE student_id=ANY(ids) AND service_date=day AND active AND plan_id IS DISTINCT FROM pid) THEN RAISE EXCEPTION 'أحد الطلاب موجود في خطة أخرى. أزل ارتباطه بها أولاً.'; END IF;
            IF jsonb_typeof(v_stops) IS DISTINCT FROM 'array' OR jsonb_array_length(v_stops)>100 THEN RAISE EXCEPTION 'مواعيد الجامعات غير صالحة.'; END IF;
            previous:=depart;
            FOR item IN SELECT value FROM jsonb_array_elements(v_stops) LOOP
                uid:=(item->>'university_id')::uuid; arrival:=(item->>'eta')::time;
                IF uid IS NULL OR arrival IS NULL OR arrival>='24:00'::time OR arrival<previous OR length(COALESCE(item->>'note',''))>200 THEN RAISE EXCEPTION 'رتّب مواعيد الجامعات بعد الانطلاق وفي اليوم نفسه.'; END IF;
                IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=ANY(ids) AND university_id=uid) OR (SELECT count(*) FROM jsonb_array_elements(v_stops) s WHERE s->>'university_id'=uid::text)<>1 THEN RAISE EXCEPTION 'جامعة غير مرتبطة أو مكررة.'; END IF;
                previous:=arrival;
            END LOOP;
            FOREACH sid IN ARRAY ids LOOP
                PERFORM 1 FROM public.profiles WHERE id=sid FOR SHARE;
                PERFORM 1 FROM public.ride_requests q JOIN public.ride_request_timings t ON t.request_id=q.id WHERE q.student_id=sid AND q.date=day AND q.status IN('approved','assigned') FOR SHARE OF q,t;
                finish:=public.uniride_expected_finish_v3(sid,day);
                IF NOT public.uniride_plan_eligible_v3(sid,day) OR finish IS NULL THEN RAISE EXCEPTION 'أحد الطلاب غير مؤهل أو لم يحدد انتهاء الدوام.'; END IF;
                IF EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=sid AND r.date=day AND r.route_type='return') THEN RAISE EXCEPTION 'أحد الطلاب موزّع على عودة فعلية.'; END IF;
                SELECT p.university_id INTO uid FROM public.profiles p WHERE p.id=sid FOR SHARE;
                SELECT (s->>'eta')::time INTO arrival FROM jsonb_array_elements(v_stops) s WHERE s->>'university_id'=uid::text;
                IF COALESCE(arrival,depart)<finish THEN RAISE EXCEPTION 'موعد استقبال الطالب يسبق انتهاء دوامه؛ عدّل موعد الجامعة أو الانطلاق.'; END IF;
            END LOOP;
            IF pid IS NULL THEN INSERT INTO public.return_plans(service_date,bus_id,departure,stops,created_by) VALUES(day,bid,depart,v_stops,actor) RETURNING id INTO pid;
            ELSE UPDATE public.return_plans SET bus_id=bid,departure=depart,stops=v_stops,version=version+1,updated_at=now() WHERE id=pid; END IF;
            UPDATE public.return_plan_members SET active=false,included=false WHERE plan_id=pid;
            FOREACH sid IN ARRAY ids LOOP
                SELECT p.university_id INTO uid FROM public.profiles p WHERE p.id=sid FOR SHARE;
                INSERT INTO public.return_plan_members(plan_id,student_id,service_date,expected_finish,university_id) VALUES(pid,sid,day,public.uniride_expected_finish_v3(sid,day),uid)
                ON CONFLICT(plan_id,student_id) DO UPDATE SET active=true,included=true,assigned=false,expected_finish=EXCLUDED.expected_finish,university_id=EXCLUDED.university_id;
            END LOOP;
            output:=jsonb_build_object('plan_id',pid,'saved',true);
        ELSIF p_action='return-plan-cancel' THEN
            UPDATE public.return_plans SET status='cancelled',version=version+1,updated_at=now() WHERE id=pid;
            UPDATE public.return_plan_members SET active=false WHERE plan_id=pid;
            output:=jsonb_build_object('plan_id',pid,'cancelled',true);
        ELSE
            IF plan.service_date<>local_day THEN RAISE EXCEPTION 'التوزيع النهائي متاح يوم الرحلة فقط.'; END IF;
            IF jsonb_typeof(p_payload->'students') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'students') NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'اختر الطلاب المؤكدين أولاً.'; END IF;
            SELECT array_agg(value::uuid) INTO ids FROM jsonb_array_elements_text(p_payload->'students');
            IF cardinality(ids)<>(SELECT count(DISTINCT value) FROM unnest(ids) value) THEN RAISE EXCEPTION 'قائمة الطلاب مكررة.'; END IF;
            FOREACH sid IN ARRAY ids LOOP
                SELECT p.university_id INTO uid FROM public.profiles p WHERE p.id=sid FOR SHARE;
                PERFORM 1 FROM public.ride_requests q JOIN public.ride_request_timings t ON t.request_id=q.id WHERE q.student_id=sid AND q.date=local_day AND q.status IN('approved','assigned') FOR SHARE OF q,t;
                finish:=public.uniride_expected_finish_v3(sid,local_day);
                IF NOT public.uniride_plan_eligible_v3(sid,local_day) OR NOT EXISTS(SELECT 1 FROM public.return_plan_members m WHERE m.plan_id=pid AND m.student_id=sid AND m.active AND m.expected_finish IS NOT DISTINCT FROM finish AND m.university_id IS NOT DISTINCT FROM uid) THEN RAISE EXCEPTION 'تغيّرت بيانات أحد الطلاب؛ عدّل الخطة وراجعها قبل التوزيع.'; END IF;
                IF NOT EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=sid AND date=local_day AND assigned=false) THEN RAISE EXCEPTION 'أحد الطلاب لم يؤكد جاهزيته للعودة.'; END IF;
            END LOOP;
            PERFORM 1 FROM public.buses WHERE id=plan.bus_id FOR SHARE;
            -- Release draft reservations within the same locked transaction.
            -- Any core v2 failure rolls this back with the trip and both ledgers.
            UPDATE public.return_plans SET status='dispatched',version=version+1,updated_at=now() WHERE id=pid;
            UPDATE public.return_plan_members SET active=false,assigned=(student_id=ANY(ids)) WHERE plan_id=pid;
            SELECT COALESCE(jsonb_agg(s.value ORDER BY s.ordinality),'[]'::jsonb) INTO selected_stops
            FROM jsonb_array_elements(plan.stops) WITH ORDINALITY s(value,ordinality)
            WHERE EXISTS(SELECT 1 FROM public.return_plan_members m WHERE m.plan_id=pid AND m.student_id=ANY(ids) AND m.university_id::text=s.value->>'university_id');
            output:=public.uniride_admin_action_v1('create-return',jsonb_build_object('date',plan.service_date,'time',plan.departure,'bus_id',plan.bus_id,'students',to_jsonb(ids),'stops',selected_stops),gen_random_uuid());
            trip:=(output->'ride_ids'->>0)::uuid;
            UPDATE public.return_plans SET ride_id=trip WHERE id=pid;
            output:=jsonb_build_object('plan_id',pid,'ride_id',trip,'assigned_count',cardinality(ids),'remaining_count',(SELECT count(*) FROM public.return_plan_members WHERE plan_id=pid AND included AND NOT assigned));
        END IF;
    END IF;
    UPDATE public.uniride_operation_keys_v1 SET result=output WHERE operation_key=p_key;
    RETURN output;
END;
$planning$;
REVOKE ALL ON FUNCTION public.uniride_return_planning_v3(text,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_return_planning_v3(text,jsonb,uuid) TO authenticated;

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
            IF EXISTS(SELECT 1 FROM public.return_plans WHERE service_date=ride_date AND bus_id=bid AND status='draft') THEN RAISE EXCEPTION 'الباص محجوز لخطة مسبقة؛ استخدم صفحة التخطيط أو ألغ الحجز المبدئي.'; END IF;
            IF EXISTS(SELECT 1 FROM public.return_plan_members WHERE service_date=ride_date AND student_id=ANY(student_ids) AND active) THEN RAISE EXCEPTION 'أحد الطلاب ضمن خطة مسبقة؛ ثبّت توزيعه من صفحة التخطيط.'; END IF;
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
                IF EXISTS(SELECT 1 FROM public.return_plan_members WHERE service_date=ride.date AND student_id=sid AND active) THEN RAISE EXCEPTION 'الطالب ضمن خطة مسبقة؛ استخدم صفحة التخطيط.'; END IF;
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
                IF EXISTS(SELECT 1 FROM public.return_plans WHERE service_date=ride.date AND bus_id=(p_payload->>'bus_id')::uuid AND status='draft') THEN RAISE EXCEPTION 'الباص محجوز لخطة مسبقة.'; END IF;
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
NOTIFY pgrst,'reload schema';
COMMIT;

