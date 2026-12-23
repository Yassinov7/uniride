-- Apply after existing migrations. No wallet/request/fare changes, no data deletion.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF to_regclass('public.uniride_experience_policy') IS NULL OR NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='return_candidates' AND column_name='confirmed_at' AND data_type='timestamp with time zone') THEN RAISE EXCEPTION 'Apply v5 and v8 first.'; END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.uniride_admin_notes (
 admin_id uuid PRIMARY KEY REFERENCES public.profiles(id), body text NOT NULL DEFAULT '' CHECK(length(body)<=5000), version integer NOT NULL DEFAULT 1 CHECK(version>0), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.uniride_return_exclusions (
 student_id uuid NOT NULL REFERENCES public.profiles(id), service_date date NOT NULL, excluded_by uuid NOT NULL REFERENCES public.profiles(id), excluded_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(student_id,service_date)
);
ALTER TABLE public.uniride_admin_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_return_exclusions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_admin_notes,public.uniride_return_exclusions FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.uniride_return_exclusions TO authenticated;
DROP POLICY IF EXISTS return_exclusions_read ON public.uniride_return_exclusions;
CREATE POLICY return_exclusions_read ON public.uniride_return_exclusions FOR SELECT TO authenticated USING(student_id=auth.uid() OR EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin'));
CREATE OR REPLACE FUNCTION public.uniride_admin_notes_v12(p_body text DEFAULT NULL,p_version integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); item public.uniride_admin_notes%ROWTYPE;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('notes:'||actor::text,0));
 SELECT * INTO item FROM public.uniride_admin_notes WHERE admin_id=actor;
 IF p_body IS NOT NULL THEN
  IF length(p_body)>5000 OR p_version IS NULL OR p_version<0 THEN RAISE EXCEPTION 'بيانات المفكرة غير صالحة.'; END IF;
  IF item.admin_id IS NULL THEN
   IF p_version<>0 THEN RAISE EXCEPTION 'تغيرت المفكرة؛ أعد تحميلها قبل الحفظ.'; END IF;
   INSERT INTO public.uniride_admin_notes(admin_id,body) VALUES(actor,p_body) RETURNING * INTO item;
  ELSIF item.version=p_version THEN
   UPDATE public.uniride_admin_notes SET body=p_body,version=version+1,updated_at=clock_timestamp() WHERE admin_id=actor RETURNING * INTO item;
  ELSIF NOT(item.version=p_version+1 AND item.body=p_body) THEN RAISE EXCEPTION 'تغيرت المفكرة في نافذة أخرى؛ انسخ ملاحظاتك ثم أعد تحميلها.';
  END IF;
 END IF;
 RETURN jsonb_build_object('body',coalesce(item.body,''),'version',coalesce(item.version,0),'updated_at',item.updated_at);
END $$;
CREATE OR REPLACE FUNCTION public.uniride_return_exclusion_v12(p_student uuid,p_date date,p_excluded boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 PERFORM pg_advisory_xact_lock(19711219,1);
 IF p_date IS DISTINCT FROM (clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date OR p_excluded IS NULL THEN RAISE EXCEPTION 'التغيير متاح لعودة اليوم فقط.'; END IF;
 IF p_excluded THEN
  IF NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=p_student AND r.date=p_date AND r.route_type='go') THEN RAISE EXCEPTION 'الطالب غير مسجل في ذهاب اليوم.'; END IF;
  IF EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=p_student AND r.date=p_date AND r.route_type='return') THEN RAISE EXCEPTION 'أزل الطالب من رحلة العودة أولاً ثم حدد أنه خارج العودة.'; END IF;
  INSERT INTO public.uniride_return_exclusions(student_id,service_date,excluded_by) VALUES(p_student,p_date,actor) ON CONFLICT(student_id,service_date) DO NOTHING;
 ELSE DELETE FROM public.uniride_return_exclusions WHERE student_id=p_student AND service_date=p_date;
 END IF;
 RETURN jsonb_build_object('student_id',p_student,'date',p_date,'excluded',p_excluded);
END $$;
CREATE OR REPLACE FUNCTION public.uniride_guard_return_exclusion_v12() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d date; kind text;
BEGIN
 SELECT date,route_type INTO d,kind FROM public.rides WHERE id=NEW.ride_id;
 IF kind='return' THEN
  PERFORM pg_advisory_xact_lock(19711219,1);
  IF EXISTS(SELECT 1 FROM public.uniride_return_exclusions WHERE student_id=NEW.student_id AND service_date=d) THEN RAISE EXCEPTION 'الطالب خارج العودة لهذا اليوم. أعده إلى القائمة قبل توزيعه.'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS uniride_return_exclusion_guard_v12 ON public.ride_students;
CREATE TRIGGER uniride_return_exclusion_guard_v12 BEFORE INSERT OR UPDATE OF ride_id,student_id ON public.ride_students FOR EACH ROW EXECUTE FUNCTION public.uniride_guard_return_exclusion_v12();
CREATE OR REPLACE FUNCTION public.uniride_guard_return_ride_v12() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $guard_ride$
BEGIN
 IF NEW.route_type='return' THEN
  PERFORM pg_advisory_xact_lock(19711219,1);
  IF EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.uniride_return_exclusions x ON x.student_id=rs.student_id AND x.service_date=NEW.date WHERE rs.ride_id=NEW.id) THEN RAISE EXCEPTION 'يوجد طالب خارج العودة في هذا اليوم؛ راجع الطلاب قبل تعديل الرحلة.'; END IF;
 END IF;
 RETURN NEW;
END $guard_ride$;
DROP TRIGGER IF EXISTS uniride_return_ride_guard_v12 ON public.rides;
CREATE TRIGGER uniride_return_ride_guard_v12 BEFORE UPDATE OF date,route_type ON public.rides FOR EACH ROW EXECUTE FUNCTION public.uniride_guard_return_ride_v12();
CREATE OR REPLACE FUNCTION public.uniride_return_position_v12() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); d date:=(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date; result jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='student') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 WITH go AS (
  SELECT DISTINCT rs.student_id FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE r.date=d AND r.route_type='go'
 ), finished AS (
  SELECT c.student_id,min(c.confirmed_at) AS confirmed_at FROM public.return_candidates c JOIN go USING(student_id) WHERE c.date=d AND NOT EXISTS(SELECT 1 FROM public.uniride_return_exclusions x WHERE x.student_id=c.student_id AND x.service_date=d) GROUP BY c.student_id
 ), waiting AS (
  SELECT f.student_id,row_number() OVER(ORDER BY confirmed_at ASC NULLS LAST,student_id) AS position FROM finished f WHERE NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=f.student_id AND r.date=d AND r.route_type='return')
 ) SELECT jsonb_build_object('finished_count',(SELECT count(*) FROM finished),'waiting_count',(SELECT count(*) FROM waiting),'position',(SELECT position FROM waiting WHERE student_id=actor),'excluded',EXISTS(SELECT 1 FROM public.uniride_return_exclusions WHERE student_id=actor AND service_date=d)) INTO result;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.uniride_confirm_return_v2(p_date date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); local_now timestamp; policy public.uniride_experience_policy%ROWTYPE;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='student') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 PERFORM pg_advisory_xact_lock(19711219,1);
 local_now:=clock_timestamp() AT TIME ZONE 'Asia/Damascus';
 IF p_date IS DISTINCT FROM local_now::date THEN RAISE EXCEPTION 'يمكن تأكيد العودة لليوم الحالي فقط.'; END IF;
 IF EXISTS(SELECT 1 FROM public.uniride_return_exclusions WHERE student_id=actor AND service_date=p_date) THEN RAISE EXCEPTION 'حدد المشرف أنك خارج العودة اليوم؛ تواصل معه لإعادتك للقائمة.'; END IF;
 -- Replays, admin assignment and removed/re-added passengers never manufacture
 -- or reset the student's original confirmation time.
 IF EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=actor AND date=p_date) OR EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=p_date AND r.route_type='return') THEN RETURN jsonb_build_object('date',p_date,'confirmed',true); END IF;
 SELECT * INTO STRICT policy FROM public.uniride_experience_policy WHERE id FOR SHARE;
 IF local_now::time<policy.return_open OR local_now::time>=policy.return_close THEN RAISE EXCEPTION 'تأكيد انتهاء الدوام متاح من % حتى قبل % بتوقيت دمشق.',to_char(policy.return_open,'HH12:MI AM'),to_char(policy.return_close,'HH12:MI AM'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=p_date AND r.route_type='go') AND NOT EXISTS(SELECT 1 FROM public.ride_requests WHERE student_id=actor AND date=p_date AND status IN('approved','assigned')) THEN RAISE EXCEPTION 'لا يوجد حجز مقبول أو رحلة ذهاب لك اليوم.'; END IF;
 INSERT INTO public.return_candidates(student_id,date,assigned,confirmed_at) VALUES(actor,p_date,false,clock_timestamp());
 RETURN jsonb_build_object('date',p_date,'confirmed',true);
END $$;
REVOKE ALL ON FUNCTION public.uniride_confirm_return_v2(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_confirm_return_v2(date) TO authenticated;

REVOKE ALL ON FUNCTION public.uniride_admin_notes_v12(text,integer),public.uniride_return_exclusion_v12(uuid,date,boolean),public.uniride_return_position_v12(),public.uniride_guard_return_exclusion_v12(),public.uniride_guard_return_ride_v12() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_admin_notes_v12(text,integer),public.uniride_return_exclusion_v12(uuid,date,boolean),public.uniride_return_position_v12() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
