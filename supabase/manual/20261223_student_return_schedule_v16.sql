-- Read-only timeline API; no bookings, balances or existing policies changed.
BEGIN;
CREATE OR REPLACE FUNCTION public.uniride_student_return_schedule_v16() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); d date:=(statement_timestamp() AT TIME ZONE 'Asia/Damascus')::date; expected integer; trips jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='student') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=actor AND r.date=d) AND NOT EXISTS(SELECT 1 FROM public.ride_requests WHERE student_id=actor AND date=d AND status IN('approved','assigned')) THEN RETURN jsonb_build_object('expected',0,'rides','[]'::jsonb); END IF;
 SELECT count(*) INTO expected FROM public.rides WHERE date=d AND route_type='go';
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'time',to_char(r.time,'HH24:MI'),'bus_id',r.bus_id,'bus_name',b.name) ORDER BY r.time,r.id),'[]'::jsonb) INTO trips FROM public.rides r LEFT JOIN public.buses b ON b.id=r.bus_id WHERE r.date=d AND r.route_type='return';
 RETURN jsonb_build_object('date',d,'expected',expected,'rides',trips);
END $$;
REVOKE ALL ON FUNCTION public.uniride_student_return_schedule_v16() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_student_return_schedule_v16() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
