-- New migration after v5/v7; does not replace the admin assignment function.
-- Historical timestamps remain unknown. No backfill with migration time.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $guard$ BEGIN
 IF to_regclass('public.uniride_experience_policy') IS NULL THEN RAISE EXCEPTION 'Apply experience policy v5 first.'; END IF;
END $guard$;
ALTER TABLE public.return_candidates ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
DO $guard$ BEGIN
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='return_candidates' AND column_name='confirmed_at' AND data_type<>'timestamp with time zone') THEN RAISE EXCEPTION 'Existing confirmed_at column has an incompatible type.'; END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.uniride_confirm_return_v2(p_date date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); local_now timestamp; policy public.uniride_experience_policy%ROWTYPE;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='student') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 PERFORM pg_advisory_xact_lock(19711219,1);
 local_now:=clock_timestamp() AT TIME ZONE 'Asia/Damascus';
 IF p_date IS DISTINCT FROM local_now::date THEN RAISE EXCEPTION 'يمكن تأكيد العودة لليوم الحالي فقط.'; END IF;
 -- Replays, admin assignment and removed/re-added passengers never manufacture
 -- or reset the student's original confirmation time.
 IF EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=actor AND date=p_date) OR EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=p_date AND r.route_type='return') THEN RETURN jsonb_build_object('date',p_date,'confirmed',true); END IF;
 SELECT * INTO STRICT policy FROM public.uniride_experience_policy WHERE id FOR SHARE;
 IF local_now::time<policy.return_open OR local_now::time>=policy.return_close THEN RAISE EXCEPTION 'تأكيد انتهاء الدوام متاح من % حتى قبل % بتوقيت دمشق.',to_char(policy.return_open,'HH24:MI'),to_char(policy.return_close,'HH24:MI'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=p_date AND r.route_type='go') AND NOT EXISTS(SELECT 1 FROM public.ride_requests WHERE student_id=actor AND date=p_date AND status IN('approved','assigned')) THEN RAISE EXCEPTION 'لا يوجد حجز مقبول أو رحلة ذهاب لك اليوم.'; END IF;
 INSERT INTO public.return_candidates(student_id,date,assigned,confirmed_at) VALUES(actor,p_date,false,clock_timestamp());
 RETURN jsonb_build_object('date',p_date,'confirmed',true);
END $$;
REVOKE ALL ON FUNCTION public.uniride_confirm_return_v2(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_confirm_return_v2(date) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
