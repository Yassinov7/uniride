-- NEW independent migration. Install once after notifications v4. No financial
-- history changes. Cancellation settings do not themselves implement refunds.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.uniride_experience_policy (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), version integer NOT NULL DEFAULT 1,
 cancellation_days_before integer NOT NULL DEFAULT 1 CHECK(cancellation_days_before BETWEEN 0 AND 7),
 cancellation_cutoff time NOT NULL DEFAULT '18:00' CHECK(cancellation_cutoff<'24:00'),
 return_open time NOT NULL DEFAULT '08:00', return_close time NOT NULL DEFAULT '18:00',
 ride_reminder_minutes integer NOT NULL DEFAULT 30 CHECK(ride_reminder_minutes BETWEEN 5 AND 180),
 updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid REFERENCES public.profiles(id),
 CHECK(return_open<return_close AND return_close<'24:00')
);
INSERT INTO public.uniride_experience_policy(id) VALUES(true);
ALTER TABLE public.uniride_experience_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_experience_policy FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.uniride_experience_policy_v5(p_payload jsonb DEFAULT NULL,p_version integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); item public.uniride_experience_policy%ROWTYPE;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role IN('admin','student')) THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF p_payload IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
  IF jsonb_typeof(p_payload)<>'object' OR (SELECT count(*) FROM jsonb_object_keys(p_payload))<>5 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('cancellation_days_before','cancellation_cutoff','return_open','return_close','ride_reminder_minutes')) THEN RAISE EXCEPTION 'إعدادات غير صالحة.'; END IF;
  IF p_payload->>'cancellation_cutoff' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR p_payload->>'return_open' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR p_payload->>'return_close' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'أوقات غير صالحة.'; END IF;
  UPDATE public.uniride_experience_policy SET cancellation_days_before=(p_payload->>'cancellation_days_before')::integer,cancellation_cutoff=(p_payload->>'cancellation_cutoff')::time,return_open=(p_payload->>'return_open')::time,return_close=(p_payload->>'return_close')::time,ride_reminder_minutes=(p_payload->>'ride_reminder_minutes')::integer,version=version+1,updated_by=actor,updated_at=now() WHERE id AND version=p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'تغيرت الإعدادات. حدّث الصفحة قبل الحفظ.'; END IF;
 END IF;
 SELECT * INTO STRICT item FROM public.uniride_experience_policy WHERE id;
 RETURN jsonb_build_object('version',item.version,'policy',jsonb_build_object('cancellation_days_before',item.cancellation_days_before,'cancellation_cutoff',to_char(item.cancellation_cutoff,'HH24:MI'),'return_open',to_char(item.return_open,'HH24:MI'),'return_close',to_char(item.return_close,'HH24:MI'),'ride_reminder_minutes',item.ride_reminder_minutes));
END $$;
REVOKE ALL ON FUNCTION public.uniride_experience_policy_v5(jsonb,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_experience_policy_v5(jsonb,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.uniride_confirm_return_v2(p_date date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); local_now timestamp; policy public.uniride_experience_policy%ROWTYPE;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='student') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 PERFORM pg_advisory_xact_lock(19711219,1);
 local_now:=clock_timestamp() AT TIME ZONE 'Asia/Damascus';
 IF p_date IS DISTINCT FROM local_now::date THEN RAISE EXCEPTION 'يمكن تأكيد العودة لليوم الحالي فقط.'; END IF;
 IF EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=actor AND date=p_date) OR EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=p_date AND r.route_type='return') THEN RETURN jsonb_build_object('date',p_date,'confirmed',true); END IF;
 SELECT * INTO STRICT policy FROM public.uniride_experience_policy WHERE id FOR SHARE;
 IF local_now::time<policy.return_open OR local_now::time>=policy.return_close THEN RAISE EXCEPTION 'تأكيد انتهاء الدوام متاح من % حتى قبل % بتوقيت دمشق.',to_char(policy.return_open,'HH24:MI'),to_char(policy.return_close,'HH24:MI'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=p_date AND r.route_type='go') AND NOT EXISTS(SELECT 1 FROM public.ride_requests WHERE student_id=actor AND date=p_date AND status IN('approved','assigned')) THEN RAISE EXCEPTION 'لا يوجد حجز مقبول أو رحلة ذهاب لك اليوم.'; END IF;
 INSERT INTO public.return_candidates(student_id,date,assigned) VALUES(actor,p_date,false);
 RETURN jsonb_build_object('date',p_date,'confirmed',true);
END $$;
CREATE OR REPLACE FUNCTION public.uniride_reminders_v4() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $reminders$
DECLARE item record; ctx jsonb; due timestamptz; local_now timestamp:=clock_timestamp() AT TIME ZONE 'Asia/Damascus'; finish time;
BEGIN
 FOR item IN SELECT r.*,rs.student_id FROM public.rides r JOIN public.ride_students rs ON rs.ride_id=r.id
 WHERE r.date=local_now::date LOOP
   ctx:=public.uniride_ride_context_v4(item.id,item.student_id);
   due:=(item.date+CASE WHEN item.route_type='return' THEN COALESCE((ctx->>'eta')::time,item.time) ELSE item.time END) AT TIME ZONE 'Asia/Damascus';
   IF due>clock_timestamp() AND due<=clock_timestamp()+make_interval(mins=>(SELECT ride_reminder_minutes FROM public.uniride_experience_policy WHERE id)) THEN
     PERFORM public.uniride_emit_v4(item.student_id,'ride_reminder',ctx||jsonb_build_object('once_key',item.id::text||':'||due::text),'reminder:ride:'||item.id::text,due);
   END IF;
 END LOOP;
END; $reminders$;
CREATE OR REPLACE FUNCTION public.uniride_other_event_v4() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $other$
DECLARE ctx jsonb; expiry timestamptz;
BEGIN
 IF TG_TABLE_NAME='wallet_transactions' THEN
   IF NEW.amount=0 THEN RETURN NULL; END IF;
   PERFORM public.uniride_emit_v4(NEW.student_id,'wallet_changed',jsonb_build_object('amount',NEW.amount,'description',NEW.description),'wallet:'||NEW.id::text,now()+interval '2 days');
 ELSIF TG_TABLE_NAME='return_candidates' THEN
   SELECT jsonb_build_object('student',p.full_name,'university',u.name,'service_date',NEW.date) INTO ctx FROM public.profiles p LEFT JOIN public.universities u ON u.id=p.university_id WHERE p.id=NEW.student_id;
   expiry:=(NEW.date+(SELECT return_close FROM public.uniride_experience_policy WHERE id)) AT TIME ZONE 'Asia/Damascus';
   PERFORM public.uniride_admin_emit_v4('return_ready',ctx,'ready:'||NEW.student_id::text||':'||NEW.date::text,expiry);
   PERFORM public.uniride_emit_v4(NEW.student_id,'return_ready',ctx,'ready:'||NEW.student_id::text||':'||NEW.date::text,expiry);
 ELSE
   RETURN NULL;
 END IF;
 RETURN NULL;
END; $other$;
COMMIT;
