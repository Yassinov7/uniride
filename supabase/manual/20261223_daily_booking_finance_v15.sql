-- INSTALL ONCE after v12/v14. Runtime is OFF until the authorized admin activates it.
-- No historical charges are inferred, moved or backfilled. Run in a coordinated app update.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF to_regclass('public.uniride_booking_policy_draft') IS NULL OR to_regclass('public.uniride_return_exclusions') IS NULL THEN RAISE EXCEPTION 'Apply v12 and v14 first.'; END IF;
 IF to_regclass('public.uniride_booking_runtime_v15') IS NOT NULL THEN RAISE EXCEPTION 'v15 already installed. Do not rerun or clear its financial ledger.'; END IF;
END $$;
CREATE TABLE public.uniride_booking_runtime_v15(id boolean PRIMARY KEY DEFAULT true CHECK(id),enabled boolean NOT NULL DEFAULT false,policy jsonb,version integer NOT NULL DEFAULT 0,updated_at timestamptz NOT NULL DEFAULT now(),updated_by uuid REFERENCES public.profiles(id));
INSERT INTO public.uniride_booking_runtime_v15(id) VALUES(true);
CREATE TABLE public.uniride_daily_bookings_v15(
 request_id uuid PRIMARY KEY REFERENCES public.ride_requests(id),student_id uuid NOT NULL REFERENCES public.profiles(id),service_date date NOT NULL,series_id uuid NOT NULL,policy jsonb NOT NULL,
 total numeric NOT NULL CHECK(total>=0),go_fare numeric NOT NULL CHECK(go_fare>=0),return_fare numeric NOT NULL CHECK(return_fare>=0),
 cutoff timestamptz NOT NULL,active boolean NOT NULL DEFAULT true,cancelled_at timestamptz,cancel_reason text,
 CHECK(go_fare+return_fare=total)
);
CREATE UNIQUE INDEX booking_active_day_v15 ON public.uniride_daily_bookings_v15(student_id,service_date) WHERE active;
CREATE TABLE public.uniride_booking_entries_v15(
 entry_key text PRIMARY KEY,request_id uuid NOT NULL REFERENCES public.uniride_daily_bookings_v15(request_id),direction text NOT NULL CHECK(direction IN('go','return')),kind text NOT NULL CHECK(kind IN('charge','refund')),
 amount numeric NOT NULL CHECK(amount>=0),transaction_id text,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(request_id,direction,kind)
);
ALTER TABLE public.uniride_booking_runtime_v15 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_daily_bookings_v15 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_booking_entries_v15 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_booking_runtime_v15,public.uniride_daily_bookings_v15,public.uniride_booking_entries_v15 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.uniride_daily_bookings_v15,public.uniride_booking_entries_v15 TO authenticated;
CREATE POLICY booking_read_v15 ON public.uniride_daily_bookings_v15 FOR SELECT TO authenticated USING(student_id=auth.uid() OR EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin'));
CREATE POLICY booking_entry_read_v15 ON public.uniride_booking_entries_v15 FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.uniride_daily_bookings_v15 b WHERE b.request_id=uniride_booking_entries_v15.request_id));
CREATE FUNCTION public.uniride_booking_post_v15(p_request uuid,p_direction text,p_kind text,p_amount numeric) RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b public.uniride_daily_bookings_v15%ROWTYPE; tx text; delta numeric; k text; previous_balance numeric; resulting_balance numeric; recorded_amount numeric;
BEGIN
 IF p_direction NOT IN('go','return') OR p_kind NOT IN('charge','refund') OR p_amount IS NULL OR p_amount<0 OR p_amount::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'قيمة مالية غير صالحة.'; END IF;
 SELECT * INTO STRICT b FROM public.uniride_daily_bookings_v15 WHERE request_id=p_request FOR UPDATE;
 k:=p_request::text||':'||p_direction||':'||p_kind;
 IF EXISTS(SELECT 1 FROM public.uniride_booking_entries_v15 WHERE entry_key=k) THEN RETURN 0; END IF;
 IF p_kind='refund' AND NOT EXISTS(SELECT 1 FROM public.uniride_booking_entries_v15 WHERE request_id=p_request AND direction=p_direction AND kind='charge' AND amount=p_amount) THEN RAISE EXCEPTION 'لا يوجد خصم فعلي مطابق للاسترداد.'; END IF;
 IF p_amount>0 THEN
  delta:=CASE WHEN p_kind='charge' THEN -p_amount ELSE p_amount END;
  SELECT balance INTO previous_balance FROM public.wallets WHERE student_id=b.student_id FOR UPDATE;
  IF NOT FOUND OR previous_balance IS NULL OR previous_balance::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'محفظة الطالب مفقودة أو رصيدها غير صالح.'; END IF;
  UPDATE public.wallets SET balance=balance+delta WHERE student_id=b.student_id RETURNING balance INTO resulting_balance;
  IF resulting_balance IS DISTINCT FROM previous_balance+delta THEN RAISE EXCEPTION 'تقسيم الأجرة ينتج دقة غير مدعومة في المحفظة. عدّل النسبة أو الأجرة.'; END IF;
  INSERT INTO public.wallet_transactions(student_id,amount,description,created_by) VALUES(b.student_id,delta,CASE WHEN p_kind='charge' THEN 'خصم ' ELSE 'استرداد ' END||CASE WHEN p_direction='go' THEN 'ذهاب ' ELSE 'عودة ' END||b.service_date::text,auth.uid()) RETURNING id::text,wallet_transactions.amount INTO tx,recorded_amount;
  IF recorded_amount IS DISTINCT FROM delta THEN RAISE EXCEPTION 'دقة مبلغ الحركة لا تطابق الخصم. عدّل نسبة التقسيم أو الأجرة.'; END IF;
 END IF;
 INSERT INTO public.uniride_booking_entries_v15(entry_key,request_id,direction,kind,amount,transaction_id) VALUES(k,p_request,p_direction,p_kind,p_amount,tx);
 RETURN p_amount;
END $$;
CREATE FUNCTION public.uniride_booking_charge_v15(p_request uuid,p_event text,p_direction text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b public.uniride_daily_bookings_v15%ROWTYPE; leg text; event text; amount numeric;
BEGIN
 SELECT * INTO b FROM public.uniride_daily_bookings_v15 WHERE request_id=p_request FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF NOT b.active THEN RAISE EXCEPTION 'هذا الحجز ملغى؛ حدّث قائمة الطلاب.'; END IF;
 FOREACH leg IN ARRAY ARRAY['go','return'] LOOP
  event:=CASE WHEN leg='return' AND NOT(b.policy->>'link_directions')::boolean THEN b.policy->>'return_charge_event' ELSE b.policy->>'charge_event' END;
  IF event=p_event AND (p_event<>'ride_assignment' OR (b.policy->>'link_directions')::boolean OR p_direction=leg) THEN
   amount:=CASE WHEN leg='go' THEN b.go_fare ELSE b.return_fare END;
   PERFORM public.uniride_booking_post_v15(p_request,leg,'charge',amount);
  END IF;
 END LOOP;
END $$;
CREATE FUNCTION public.uniride_booking_snapshot_v15() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE runtime public.uniride_booking_runtime_v15%ROWTYPE; settings public.uniride_experience_policy%ROWTYPE; fare numeric; go_amount numeric;
BEGIN
 PERFORM pg_advisory_xact_lock(19711219,1);
 SELECT * INTO STRICT runtime FROM public.uniride_booking_runtime_v15 WHERE id;
 IF NOT runtime.enabled THEN RETURN NEW; END IF;
 IF NEW.status<>'pending' OR NEW.group_id IS NULL THEN RAISE EXCEPTION 'الحجز الجديد يجب أن يبدأ بطلب مراجعة.'; END IF;
 IF EXISTS(SELECT 1 FROM public.ride_requests q WHERE q.student_id=NEW.student_id AND q.date=NEW.date AND q.id<>NEW.id AND q.status IN('pending','approved','assigned')) OR EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=NEW.student_id AND r.date=NEW.date) THEN RAISE EXCEPTION 'يوجد حجز أو رحلة لهذا اليوم بالفعل.'; END IF;
 SELECT l.fare INTO fare FROM public.profiles p JOIN public.locations l ON l.id=p.location_id WHERE p.id=NEW.student_id FOR SHARE OF p,l;
 IF fare IS NULL OR fare<0 OR fare>1000000000 OR fare::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'أجرة المنطقة غير صالحة؛ تواصل مع المشرف.'; END IF;
 SELECT * INTO STRICT settings FROM public.uniride_experience_policy WHERE id;
 go_amount:=fare*(runtime.policy->>'go_share_percent')::numeric/100;
 INSERT INTO public.uniride_daily_bookings_v15(request_id,student_id,service_date,series_id,policy,total,go_fare,return_fare,cutoff)
 VALUES(NEW.id,NEW.student_id,NEW.date,NEW.group_id,runtime.policy||jsonb_build_object('version',runtime.version),fare,go_amount,fare-go_amount,((NEW.date-settings.cancellation_days_before)+settings.cancellation_cutoff) AT TIME ZONE 'Asia/Damascus');
 DELETE FROM public.uniride_return_exclusions WHERE student_id=NEW.student_id AND service_date=NEW.date AND service_date>(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date;
 PERFORM public.uniride_booking_charge_v15(NEW.id,'request_submit');
 RETURN NEW;
END $$;
CREATE TRIGGER booking_snapshot_v15 AFTER INSERT ON public.ride_requests FOR EACH ROW EXECUTE FUNCTION public.uniride_booking_snapshot_v15();
CREATE FUNCTION public.uniride_booking_status_v15() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b public.uniride_daily_bookings_v15%ROWTYPE; e record;
BEGIN
 IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(19711219,1);
 SELECT * INTO b FROM public.uniride_daily_bookings_v15 WHERE request_id=NEW.id FOR UPDATE;
 IF NOT FOUND OR NOT b.active THEN RETURN NEW; END IF;
 IF NEW.status='approved' THEN
  IF OLD.status='pending' AND auth.uid()<>'fb17df96-81ef-4b10-80d4-99521abf3e62'::uuid AND (b.policy->>'charge_event'='request_approval' OR b.policy->>'return_charge_event'='request_approval') THEN RAISE EXCEPTION 'قبول هذا الحجز يتطلب حساب المشرف المالي المخول.'; END IF;
  PERFORM public.uniride_booking_charge_v15(NEW.id,'request_approval');
 ELSIF NEW.status='rejected' THEN
  -- A refused pending request must return pre-approval charges in full.
  IF OLD.status<>'pending' THEN RAISE EXCEPTION 'استخدم إلغاء الحجز المخصص بدل رفض يوم مقبول.'; END IF;
  IF auth.uid()<>'fb17df96-81ef-4b10-80d4-99521abf3e62'::uuid AND EXISTS(SELECT 1 FROM public.uniride_booking_entries_v15 WHERE request_id=NEW.id AND kind='charge' AND amount>0) THEN RAISE EXCEPTION 'رفض حجز مخصوم يحتاج المشرف المالي.'; END IF;
  FOR e IN SELECT * FROM public.uniride_booking_entries_v15 WHERE request_id=NEW.id AND kind='charge' LOOP PERFORM public.uniride_booking_post_v15(NEW.id,e.direction,'refund',e.amount); END LOOP;
  UPDATE public.uniride_daily_bookings_v15 SET active=false,cancel_reason='rejected' WHERE request_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER booking_status_v15 AFTER UPDATE OF status ON public.ride_requests FOR EACH ROW EXECUTE FUNCTION public.uniride_booking_status_v15();
CREATE FUNCTION public.uniride_booking_assignment_v15() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r public.rides%ROWTYPE; b public.uniride_daily_bookings_v15%ROWTYPE;
BEGIN
 PERFORM pg_advisory_xact_lock(19711219,1);
 IF TG_OP='UPDATE' AND NEW.student_id=OLD.student_id THEN
  IF EXISTS(SELECT 1 FROM public.rides a JOIN public.rides z ON z.id=NEW.ride_id WHERE a.id=OLD.ride_id AND a.date=z.date AND a.route_type=z.route_type) THEN RETURN NEW; END IF;
 END IF;
 SELECT * INTO STRICT r FROM public.rides WHERE id=NEW.ride_id;
 SELECT * INTO b FROM public.uniride_daily_bookings_v15 WHERE student_id=NEW.student_id AND service_date=r.date AND active FOR UPDATE;
 IF NOT FOUND THEN
  IF EXISTS(SELECT 1 FROM public.uniride_daily_bookings_v15 WHERE student_id=NEW.student_id AND service_date=r.date) THEN RAISE EXCEPTION 'لا يوجد حجز فعال لهذا اليوم؛ لا تعد توزيع حجز ملغى.'; END IF;
  RETURN NEW;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ride_requests WHERE id=b.request_id AND status IN('approved','assigned')) THEN RAISE EXCEPTION 'يلزم قبول حجز هذا اليوم قبل توزيعه.'; END IF;
 PERFORM public.uniride_booking_charge_v15(b.request_id,'ride_assignment',r.route_type);
 RETURN NEW;
END $$;
CREATE TRIGGER booking_assignment_v15 AFTER INSERT OR UPDATE OF ride_id,student_id ON public.ride_students FOR EACH ROW EXECUTE FUNCTION public.uniride_booking_assignment_v15();
CREATE FUNCTION public.uniride_booking_cancel_day_v15(p_request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b public.uniride_daily_bookings_v15%ROWTYPE; e record; local_now timestamp:=statement_timestamp() AT TIME ZONE 'Asia/Damascus'; refunded numeric:=0; consumed boolean;
BEGIN
 SELECT * INTO STRICT b FROM public.uniride_daily_bookings_v15 WHERE request_id=p_request FOR UPDATE;
 IF b.cancelled_at IS NOT NULL THEN RETURN jsonb_build_object('request_id',p_request,'refunded',0,'already_cancelled',true); END IF;
 IF NOT b.active OR b.service_date<local_now::date THEN RAISE EXCEPTION 'هذا اليوم غير متاح للإلغاء.'; END IF;
 IF NOT(b.policy->>'allow_cancellation')::boolean THEN RAISE EXCEPTION 'الإلغاء غير متاح وفق سياسة هذا الحجز.'; END IF;
 IF EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=b.student_id AND r.date=b.service_date AND r.route_type='return' AND r.date+r.time<=local_now) THEN RAISE EXCEPTION 'بدأت رحلة العودة؛ تواصل مع المشرف بشأن هذا اليوم.'; END IF;
 IF statement_timestamp()<b.cutoff AND (b.policy->>'refund_before_cutoff')::boolean THEN
  FOR e IN SELECT * FROM public.uniride_booking_entries_v15 WHERE request_id=p_request AND kind='charge' ORDER BY direction LOOP
   consumed:=EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=b.student_id AND r.date=b.service_date AND r.route_type=e.direction AND r.date+r.time<=local_now);
   IF NOT consumed THEN refunded:=refunded+public.uniride_booking_post_v15(p_request,e.direction,'refund',e.amount); END IF;
  END LOOP;
 END IF;
 UPDATE public.uniride_daily_bookings_v15 SET active=false,cancelled_at=clock_timestamp(),cancel_reason='cancelled' WHERE request_id=p_request;
 -- Preserve a departed go journey as history; remove only upcoming assignments.
 DELETE FROM public.ride_students rs USING public.rides r WHERE r.id=rs.ride_id AND rs.student_id=b.student_id AND r.date=b.service_date AND r.date+r.time>local_now;
 INSERT INTO public.uniride_return_exclusions(student_id,service_date,excluded_by) VALUES(b.student_id,b.service_date,auth.uid()) ON CONFLICT DO NOTHING;
 UPDATE public.ride_requests SET status='rejected' WHERE id=p_request;
 PERFORM public.uniride_emit_v4(b.student_id,'request_cancelled',jsonb_build_object('service_date',b.service_date,'refunded',refunded,'cutoff',b.cutoff),'booking-cancel:'||p_request::text,now()+interval '7 days');
 PERFORM public.uniride_admin_emit_v4('request_cancelled',jsonb_build_object('service_date',b.service_date,'student',(SELECT full_name FROM public.profiles WHERE id=b.student_id),'refunded',refunded,'audience','admin'),'booking-cancel:'||p_request::text,now()+interval '7 days');
 RETURN jsonb_build_object('request_id',p_request,'refunded',refunded);
END $$;

CREATE FUNCTION public.uniride_booking_control_v15(p_activate boolean DEFAULT NULL,p_version integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE fare_text text; settings public.uniride_experience_policy%ROWTYPE; actor uuid:=auth.uid(); runtime public.uniride_booking_runtime_v15%ROWTYPE; draft public.uniride_booking_policy_draft%ROWTYPE;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role IN('admin','student')) THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 PERFORM pg_advisory_xact_lock(19711219,1);
 SELECT * INTO STRICT runtime FROM public.uniride_booking_runtime_v15 WHERE id FOR UPDATE;
 IF p_activate IS NOT NULL THEN
  IF actor<>'fb17df96-81ef-4b10-80d4-99521abf3e62'::uuid OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'تفعيل سياسة المال يحتاج المشرف المالي المخول.'; END IF;
  IF p_activate THEN
   SELECT * INTO STRICT draft FROM public.uniride_booking_policy_draft WHERE id FOR SHARE;
   IF draft.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'تغيرت المسودة؛ احفظها وأعد مراجعتها قبل التفعيل.'; END IF;
   IF NOT public.uniride_booking_policy_valid_v14(draft.policy) OR jsonb_typeof(draft.policy->'go_share_percent') IS DISTINCT FROM 'number' OR draft.policy->>'fare_basis' IS DISTINCT FROM 'daily_total' THEN RAISE EXCEPTION 'حدد توزيع أجرة الذهاب والعودة قبل التفعيل.'; END IF;
   IF NOT runtime.enabled OR runtime.policy IS DISTINCT FROM draft.policy THEN
    UPDATE public.uniride_booking_runtime_v15 SET enabled=true,policy=draft.policy,version=version+1,updated_at=clock_timestamp(),updated_by=actor WHERE id RETURNING * INTO runtime;
   END IF;
  ELSE
   IF runtime.enabled THEN UPDATE public.uniride_booking_runtime_v15 SET enabled=false,version=version+1,updated_at=clock_timestamp(),updated_by=actor WHERE id RETURNING * INTO runtime; END IF;
  END IF;
 END IF;
 SELECT * INTO STRICT settings FROM public.uniride_experience_policy WHERE id;
 SELECT l.fare::text INTO fare_text FROM public.profiles p JOIN public.locations l ON l.id=p.location_id WHERE p.id=actor AND p.role='student';
 RETURN jsonb_build_object('fare',fare_text,'experience_version',settings.version,'cancellation_days_before',settings.cancellation_days_before,'cancellation_cutoff',to_char(settings.cancellation_cutoff,'HH24:MI'),'enabled',runtime.enabled,'policy',CASE WHEN runtime.enabled THEN runtime.policy ELSE NULL END,'version',runtime.version,'installed',true);
END $$;
CREATE FUNCTION public.uniride_booking_cancel_quote_v15(p_request uuid,p_scope text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE anchor public.uniride_daily_bookings_v15%ROWTYPE; b public.uniride_daily_bookings_v15%ROWTYPE; e record; local_now timestamp:=statement_timestamp() AT TIME ZONE 'Asia/Damascus'; amount numeric; total_refund numeric:=0; days jsonb:='[]'::jsonb;
BEGIN
 SELECT * INTO anchor FROM public.uniride_daily_bookings_v15 WHERE request_id=p_request;
 IF NOT FOUND THEN RAISE EXCEPTION 'حجز قديم لا يرتبط بخصم يومي موثوق. تواصل مع المشرف لإلغائه.'; END IF;
 IF p_scope IS NULL OR p_scope NOT IN('single','following') OR NOT anchor.active THEN RAISE EXCEPTION 'الحجز أو نطاق الإلغاء غير متاح.'; END IF;
 FOR b IN SELECT * FROM public.uniride_daily_bookings_v15 WHERE student_id=anchor.student_id AND active AND (request_id=anchor.request_id OR (p_scope='following' AND series_id=anchor.series_id AND service_date>=anchor.service_date AND extract(isodow FROM service_date)=extract(isodow FROM anchor.service_date))) ORDER BY service_date,request_id LOOP
  IF b.service_date<local_now::date OR NOT(b.policy->>'allow_cancellation')::boolean THEN RAISE EXCEPTION 'أحد الأيام غير متاح للإلغاء.'; END IF;
  IF EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=b.student_id AND r.date=b.service_date AND r.route_type='return' AND r.date+r.time<=local_now) THEN RAISE EXCEPTION 'بدأت رحلة العودة لأحد الأيام؛ راجع المشرف.'; END IF;
  amount:=0;
  IF statement_timestamp()<b.cutoff AND (b.policy->>'refund_before_cutoff')::boolean THEN
   SELECT coalesce(sum(c.amount),0) INTO amount FROM public.uniride_booking_entries_v15 c WHERE c.request_id=b.request_id AND c.kind='charge'
   AND NOT EXISTS(SELECT 1 FROM public.uniride_booking_entries_v15 f WHERE f.request_id=c.request_id AND f.direction=c.direction AND f.kind='refund')
   AND NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=b.student_id AND r.date=b.service_date AND r.route_type=c.direction AND r.date+r.time<=local_now);
  END IF;
  total_refund:=total_refund+amount;
  days:=days||jsonb_build_array(jsonb_build_object('request_id',b.request_id,'date',b.service_date,'cutoff',b.cutoff,'refundable',amount::text,'before_cutoff',statement_timestamp()<b.cutoff));
 END LOOP;
 RETURN jsonb_build_object('request_id',p_request,'scope',p_scope,'days',days,'refundable',total_refund::text);
END $$;
CREATE FUNCTION public.uniride_booking_action_v15(p_action text,p_payload jsonb,p_key uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); role_name text; previous public.uniride_operation_keys_v1%ROWTYPE; runtime public.uniride_booking_runtime_v15%ROWTYPE; b public.uniride_daily_bookings_v15%ROWTYPE; dates date[]; d date; n integer; repeats integer; series_uuid uuid; request uuid; output jsonb; quote jsonb; day jsonb; rows_out jsonb:='[]'::jsonb;
BEGIN
 SELECT role INTO role_name FROM public.profiles WHERE id=actor;
 IF actor IS NULL OR role_name IS NULL OR role_name NOT IN('admin','student') OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' OR p_action IS NULL OR p_action NOT IN('request-create','request-status','request-cancel','cancel-preview') THEN RAISE EXCEPTION 'طلب غير مسموح.'; END IF;
 PERFORM pg_advisory_xact_lock(19711219,1);
 IF p_action IN('request-cancel','cancel-preview') THEN
  SELECT * INTO b FROM public.uniride_daily_bookings_v15 WHERE request_id=(p_payload->>'request_id')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'هذا الحجز القديم يحتاج مراجعة المشرف؛ لا يمكن افتراض خصمه.'; END IF;
  IF (role_name='student' AND b.student_id<>actor) OR (role_name='admin' AND actor<>'fb17df96-81ef-4b10-80d4-99521abf3e62'::uuid) THEN RAISE EXCEPTION 'غير مسموح بإلغاء هذا الحجز.'; END IF;
 END IF;
 IF p_action='cancel-preview' THEN RETURN public.uniride_booking_cancel_quote_v15(b.request_id,p_payload->>'scope'); END IF;
 IF p_key IS NULL THEN RAISE EXCEPTION 'معرف العملية مطلوب.'; END IF;
 SELECT * INTO previous FROM public.uniride_operation_keys_v1 WHERE operation_key=p_key;
 IF FOUND THEN
  IF previous.actor_id<>actor OR previous.action<>p_action OR previous.payload<>p_payload THEN RAISE EXCEPTION 'معرف العملية مستخدم لطلب مختلف.'; END IF;
  RETURN previous.result;
 END IF;
 INSERT INTO public.uniride_operation_keys_v1(operation_key,actor_id,action,payload) VALUES(p_key,actor,p_action,p_payload);
 IF p_action='request-create' THEN
  IF role_name<>'student' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('dates','group_id','repeat','policy_version','experience_version','expected_fare')) OR jsonb_typeof(p_payload->'dates') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'dates') NOT BETWEEN 1 AND 7 THEN RAISE EXCEPTION 'بيانات الحجز غير صالحة.'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_payload->'dates') v WHERE v IS NULL OR v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') THEN RAISE EXCEPTION 'تواريخ غير صالحة.'; END IF;
  SELECT array_agg(value::date ORDER BY value::date) INTO dates FROM jsonb_array_elements_text(p_payload->'dates');
  repeats:=(p_payload->>'repeat')::integer; series_uuid:=(p_payload->>'group_id')::uuid;
  SELECT * INTO STRICT runtime FROM public.uniride_booking_runtime_v15 WHERE id;
  IF series_uuid IS NULL OR repeats IS NULL OR repeats NOT BETWEEN 1 AND 4 OR (p_payload->>'policy_version')::integer IS DISTINCT FROM runtime.version THEN RAISE EXCEPTION 'تغيرت سياسة الحجز؛ حدّث الصفحة وراجع التكلفة قبل الإرسال.'; END IF;
  IF repeats > (CASE WHEN runtime.enabled THEN (runtime.policy->>'recurrence_weeks')::integer ELSE 1 END) THEN RAISE EXCEPTION 'عدد أسابيع التكرار غير مسموح.'; END IF;
  IF dates[1]<=(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date OR dates[array_length(dates,1)]-dates[1]>6 OR cardinality(dates)<>(SELECT count(DISTINCT value) FROM unnest(dates) value) OR dates[1]-((extract(dow FROM dates[1])::integer+2)%7)<>dates[array_length(dates,1)]-((extract(dow FROM dates[array_length(dates,1)])::integer+2)%7) THEN RAISE EXCEPTION 'اختر أيامًا قادمة من أسبوع واحد.'; END IF;
  IF EXISTS(SELECT 1 FROM public.ride_requests WHERE student_id=actor AND ride_requests.group_id=series_uuid) THEN RAISE EXCEPTION 'هذه السلسلة أرسلت مسبقًا؛ راجع السجل.'; END IF;
  PERFORM 1 FROM public.uniride_experience_policy WHERE id AND version=(p_payload->>'experience_version')::integer FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'تغيرت مواعيد الاسترداد؛ حدّث سياسة الحجز قبل التأكيد.'; END IF;
  IF runtime.enabled THEN
   PERFORM 1 FROM public.profiles p JOIN public.locations l ON l.id=p.location_id WHERE p.id=actor AND jsonb_typeof(p_payload->'expected_fare')='string' AND l.fare=(p_payload->>'expected_fare')::numeric FOR SHARE OF p,l;
   IF NOT FOUND THEN RAISE EXCEPTION 'تغيرت أجرة المنطقة أو لم تحدد؛ حدّث السياسة وراجع التكلفة قبل الإرسال.'; END IF;
  END IF;
  FOR n IN 0..repeats-1 LOOP FOREACH d IN ARRAY dates LOOP
   INSERT INTO public.ride_requests(student_id,date,group_id,status) VALUES(actor,d+n*7,series_uuid,'pending') RETURNING id INTO request;
   rows_out:=rows_out||jsonb_build_array(jsonb_build_object('id',request));
  END LOOP; END LOOP;
  output:=rows_out;
 ELSIF p_action='request-status' THEN
  IF role_name<>'admin' OR p_payload->>'status' IS NULL OR p_payload->>'status' NOT IN('approved','rejected') OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('group_id','student_id','status')) THEN RAISE EXCEPTION 'قرار الحجز غير صالح.'; END IF;
  WITH changed AS (UPDATE public.ride_requests SET status=p_payload->>'status' WHERE ride_requests.group_id=(p_payload->>'group_id')::uuid AND student_id=(p_payload->>'student_id')::uuid AND status='pending' RETURNING id) SELECT coalesce(jsonb_agg(jsonb_build_object('id',id)),'[]'::jsonb) INTO output FROM changed;
  IF jsonb_array_length(output)=0 THEN RAISE EXCEPTION 'لم تبق أيام معلقة لهذا الطلب. حدّث القائمة.'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('request_id','scope','expected_refund')) OR jsonb_typeof(p_payload->'expected_refund') NOT IN('number','string') THEN RAISE EXCEPTION 'راجع معاينة الإلغاء قبل التأكيد.'; END IF;
  quote:=public.uniride_booking_cancel_quote_v15(b.request_id,p_payload->>'scope');
  IF (p_payload->>'expected_refund')::numeric IS DISTINCT FROM (quote->>'refundable')::numeric THEN RAISE EXCEPTION 'تغيّر مبلغ الاسترداد أو انتهت المهلة. حدّث المعاينة ثم أكد مجددًا.'; END IF;
  FOR day IN SELECT value FROM jsonb_array_elements(quote->'days') LOOP rows_out:=rows_out||jsonb_build_array(public.uniride_booking_cancel_day_v15((day->>'request_id')::uuid)); END LOOP;
  output:=jsonb_build_object('request_id',b.request_id,'scope',p_payload->>'scope','days',rows_out,'refunded',quote->>'refundable');
 END IF;
 UPDATE public.uniride_operation_keys_v1 SET result=output WHERE operation_key=p_key;
 RETURN output;
END $$;
-- New clients must use atomic server RPCs; old browser writes cannot bypass snapshots.
REVOKE INSERT,UPDATE,DELETE ON public.ride_requests FROM PUBLIC,anon,authenticated;
DO $columns$ DECLARE col record; BEGIN
 FOR col IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='ride_requests' LOOP
  EXECUTE format('REVOKE INSERT (%I), UPDATE (%I) ON public.ride_requests FROM PUBLIC,anon,authenticated',col.column_name,col.column_name);
 END LOOP;
END $columns$;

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
                -- Admin may assign a go passenger without a student confirmation.
                IF p_action = 'create-go' THEN
                    -- Preserve weekly repeat: future weeks need not already have
                    -- requests, but the first selected date must be approved.
                    IF i = 0 AND NOT EXISTS (SELECT 1 FROM public.ride_requests q WHERE q.student_id = sid AND q.date = ride_date AND q.status = 'approved') THEN
                        RAISE EXCEPTION 'أحد الطلبات لم يعد معتمدًا؛ حدّث القائمة';
                    END IF;
                    IF EXISTS(SELECT 1 FROM public.uniride_daily_bookings_v15 WHERE student_id=sid AND service_date IN(ride_date,ride_date+i*7)) THEN
                        IF NOT EXISTS(SELECT 1 FROM public.uniride_daily_bookings_v15 b JOIN public.ride_requests q ON q.id=b.request_id WHERE b.student_id=sid AND b.service_date=ride_date+i*7 AND b.active AND q.status='approved') THEN RAISE EXCEPTION 'يلزم حجز مقبول لكل يوم مكرر ضمن السياسة الجديدة.'; END IF;
                        -- Assignment trigger posts only the unpaid leg(s) selected by the snapshot.
                    ELSE
                    SELECT l.fare INTO fare FROM public.profiles p JOIN public.locations l ON l.id = p.location_id WHERE p.id = sid;
                    IF fare IS NULL OR fare < 0 OR fare::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'أجرة الطالب غير صالحة'; END IF;
                    SELECT w.balance INTO current_balance FROM public.wallets w WHERE w.student_id = sid FOR UPDATE;
                    IF NOT FOUND THEN RAISE EXCEPTION 'محفظة أحد الطلاب غير موجودة'; END IF;
                    UPDATE public.wallets SET balance = balance - fare WHERE student_id = sid;
                    INSERT INTO public.wallet_transactions(student_id, amount, description, created_by)
                    VALUES (sid, -fare, 'رحلة ذهاب/عودة', actor);
                    END IF;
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
        IF p_action='remove-student' AND COALESCE((p_payload->>'refund')::boolean,false) AND EXISTS(SELECT 1 FROM public.uniride_daily_bookings_v15 WHERE student_id=sid AND service_date=ride.date AND active) THEN
            IF actor<>'fb17df96-81ef-4b10-80d4-99521abf3e62'::uuid THEN RAISE EXCEPTION 'الإلغاء المالي يحتاج المشرف المخول.'; END IF;
            RAISE EXCEPTION 'لهذا اليوم خصم موثق. استخدم إلغاء الحجز من الطلبات لمعاينة الاسترداد حسب المهلة.';
        END IF;
        IF ride.route_type = 'return' THEN
            IF COALESCE((p_payload->>'charge')::boolean,false) OR COALESCE((p_payload->>'refund')::boolean,false) THEN RAISE EXCEPTION 'العودة دون خصم أو استرداد مالي.'; END IF;
            IF p_action = 'add-student' THEN
                IF EXISTS(SELECT 1 FROM public.return_plan_members WHERE service_date=ride.date AND student_id=sid AND active) THEN RAISE EXCEPTION 'الطالب ضمن خطة مسبقة؛ استخدم صفحة التخطيط.'; END IF;
                IF ride.date <> clock_now::date THEN RAISE EXCEPTION 'الإضافة متاحة لعودة اليوم فقط.'; END IF;
                IF NOT EXISTS (SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=sid AND r.date=ride.date AND r.route_type='go') THEN RAISE EXCEPTION 'الطالب غير جاهز للعودة اليوم.'; END IF;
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
                IF EXISTS(SELECT 1 FROM public.uniride_daily_bookings_v15 WHERE student_id=sid AND service_date=ride.date) THEN charge:=false; END IF;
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
REVOKE ALL ON FUNCTION public.uniride_admin_action_v1(text,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_admin_action_v1(text,jsonb,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.uniride_booking_event_v4() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $booking$
DECLARE ctx jsonb; days jsonb; gid text; kind text;
BEGIN
 IF EXISTS(SELECT 1 FROM public.uniride_daily_bookings_v15 WHERE request_id=NEW.id AND cancelled_at IS NOT NULL) THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND (NEW.status IS NOT DISTINCT FROM OLD.status OR OLD.status<>'pending' OR NEW.status NOT IN('approved','rejected')) THEN RETURN NULL; END IF;
 gid:=COALESCE(NEW.group_id::text,NEW.id::text);
 SELECT jsonb_agg(q.date ORDER BY q.date) INTO days FROM public.ride_requests q WHERE q.student_id=NEW.student_id AND (q.group_id=NEW.group_id OR NEW.group_id IS NULL AND q.id=NEW.id) AND q.status=NEW.status AND NOT EXISTS(SELECT 1 FROM public.uniride_daily_bookings_v15 b WHERE b.request_id=q.id AND b.cancelled_at IS NOT NULL) AND q.date>=(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date;
 IF days IS NULL THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('student',p.full_name,'dates',days,'group_id',gid) INTO ctx FROM public.profiles p WHERE p.id=NEW.student_id;
 IF TG_OP='INSERT' THEN
   IF NEW.status='pending' THEN PERFORM public.uniride_admin_emit_v4('request_new',ctx,'booking-new:'||gid,now()+interval '7 days'); END IF;
 ELSE
   kind:=CASE WHEN NEW.status='approved' THEN 'request_approved' ELSE 'request_rejected' END;
   PERFORM public.uniride_emit_v4(NEW.student_id,kind,ctx,'booking-decision:'||gid,now()+interval '7 days');
 END IF;
 RETURN NULL;
END; $booking$;

REVOKE ALL ON FUNCTION public.uniride_booking_post_v15(uuid,text,text,numeric),public.uniride_booking_charge_v15(uuid,text,text),public.uniride_booking_snapshot_v15(),public.uniride_booking_status_v15(),public.uniride_booking_assignment_v15(),public.uniride_booking_cancel_day_v15(uuid),public.uniride_booking_cancel_quote_v15(uuid,text),public.uniride_booking_control_v15(boolean,integer),public.uniride_booking_action_v15(text,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_booking_control_v15(boolean,integer),public.uniride_booking_action_v15(text,jsonb,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
