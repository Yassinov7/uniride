-- New migration after notifications v4 and experience policy v5.
-- Uses the existing minutely push claim/Cron. No new Cron or financial writes.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $guard$ BEGIN
 IF to_regclass('public.uniride_experience_policy') IS NULL OR to_regclass('public.uniride_notifications') IS NULL THEN RAISE EXCEPTION 'Apply v4/v5 first.'; END IF;
 IF to_regprocedure('public.uniride_debt_reminders_v10(timestamp with time zone)') IS NOT NULL THEN RAISE EXCEPTION 'Debt reminders v10 already exists. Do not rerun.'; END IF;
END $guard$;
ALTER TABLE public.uniride_experience_policy DROP CONSTRAINT IF EXISTS uniride_experience_policy_ride_reminder_minutes_check;
ALTER TABLE public.uniride_experience_policy ADD CONSTRAINT ride_reminder_minutes_v10 CHECK(ride_reminder_minutes BETWEEN 1 AND 180);

-- Optional clock is only for isolated database tests; clients and the service
-- role cannot call this helper directly. Production calls use the server clock.
CREATE FUNCTION public.uniride_debt_reminders_v10(p_now timestamptz DEFAULT clock_timestamp()) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $debt$
DECLARE local_now timestamp:=p_now AT TIME ZONE 'Asia/Damascus'; local_day date:=local_now::date;
 item record; deadline date; scope text; expiry timestamptz;
BEGIN
 IF p_now IS NULL OR NOT isfinite(p_now) THEN RETURN; END IF;
 IF local_now::time<time '14:00' THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock(19711219,10);
 deadline:=local_day+((4-extract(dow FROM local_day)::integer+7)%7);
 scope:='debt:daily:'||local_day::text;
 expiry:=(local_day+1+time '00:00') AT TIME ZONE 'Asia/Damascus';
 FOR item IN SELECT w.student_id,w.balance FROM public.wallets w JOIN public.profiles p ON p.id=w.student_id
 WHERE p.role='student' AND w.balance<0 AND w.balance::text NOT IN('NaN','Infinity','-Infinity')
 AND NOT EXISTS(SELECT 1 FROM public.uniride_notifications n WHERE n.recipient_id=w.student_id AND n.scope_key=scope)
 ORDER BY w.student_id LOOP
  PERFORM public.uniride_emit_v4(item.student_id,'wallet_debt_reminder',jsonb_build_object('balance',item.balance::text,'reminder_date',local_day,'deadline_date',deadline,'once_key',local_day::text),scope,expiry);
 END LOOP;
END; $debt$;
REVOKE ALL ON FUNCTION public.uniride_debt_reminders_v10(timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.uniride_reminders_v4() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $reminders$
DECLARE item record; ctx jsonb; due timestamptz; local_now timestamp:=clock_timestamp() AT TIME ZONE 'Asia/Damascus'; finish time;
BEGIN
 PERFORM public.uniride_debt_reminders_v10();
 FOR item IN SELECT r.*,rs.student_id FROM public.rides r JOIN public.ride_students rs ON rs.ride_id=r.id
 WHERE r.date=local_now::date LOOP
   ctx:=public.uniride_ride_context_v4(item.id,item.student_id);
   due:=(item.date+CASE WHEN item.route_type='return' THEN COALESCE((ctx->>'eta')::time,item.time) ELSE item.time END) AT TIME ZONE 'Asia/Damascus';
   IF due>clock_timestamp() AND due<=clock_timestamp()+make_interval(mins=>(SELECT ride_reminder_minutes FROM public.uniride_experience_policy WHERE id)) THEN
     PERFORM public.uniride_emit_v4(item.student_id,'ride_reminder',ctx||jsonb_build_object('once_key',item.id::text||':'||due::text),'reminder:ride:'||item.id::text,due);
   END IF;
 END LOOP;
END; $reminders$;
CREATE OR REPLACE FUNCTION public.uniride_push_check_v4(p_id uuid,p_token uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $check$
 SELECT EXISTS(SELECT 1 FROM public.uniride_push_deliveries d JOIN public.uniride_notifications n ON n.id=d.notification_id JOIN public.uniride_push_subscriptions s ON s.id=d.subscription_id WHERE d.id=p_id AND d.lease_token=p_token AND d.status='sending' AND d.lease_until>now() AND s.active AND s.recipient_id=n.recipient_id AND n.expires_at>now() AND n.superseded_at IS NULL
 AND (n.kind<>'wallet_debt_reminder' OR EXISTS(SELECT 1 FROM public.wallets w WHERE w.student_id=n.recipient_id AND w.balance<0 AND w.balance::text NOT IN('NaN','Infinity','-Infinity') AND w.balance=(n.context->>'balance')::numeric AND n.context->>'reminder_date'=(now() AT TIME ZONE 'Asia/Damascus')::date::text))
 AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=n.recipient_id AND p.role IN('admin','student') AND (n.kind='test' OR COALESCE(n.context->>'audience','student')=p.role))
 AND (n.kind NOT IN('ride_assigned','ride_changed','ride_reminder') OR EXISTS(SELECT 1 FROM public.ride_students rs WHERE rs.student_id=n.recipient_id AND rs.ride_id=(n.context->>'ride_id')::uuid AND public.uniride_ride_context_v4(rs.ride_id,rs.student_id)=n.context-'old_bus'-'old_departure'-'once_key'))
 AND (n.kind<>'finish_reminder' OR (NOT EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=n.recipient_id AND date=(n.context->>'service_date')::date) AND NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=n.recipient_id AND r.date=(n.context->>'service_date')::date AND r.route_type='return'))));
$check$;
REVOKE ALL ON FUNCTION public.uniride_reminders_v4(),public.uniride_push_check_v4(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_push_check_v4(uuid,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.uniride_push_claim_v4() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $claim$
DECLARE output jsonb;
BEGIN
 PERFORM public.uniride_reminders_v4();
 UPDATE public.uniride_push_deliveries SET status='failed',lease_token=NULL,lease_until=NULL WHERE status='sending' AND lease_until<now() AND attempts>=6;
 UPDATE public.uniride_push_deliveries d SET status='cancelled',lease_token=NULL FROM public.uniride_notifications n,public.uniride_push_subscriptions s
 WHERE d.notification_id=n.id AND d.subscription_id=s.id AND d.status IN('pending','sending') AND (n.expires_at<=now() OR n.superseded_at IS NOT NULL OR NOT s.active OR n.recipient_id<>s.recipient_id);
 WITH picked AS (SELECT d.id FROM public.uniride_push_deliveries d JOIN public.uniride_notifications n ON n.id=d.notification_id WHERE (d.status='pending' AND d.available_at<=now() OR d.status='sending' AND d.lease_until<now()) AND d.attempts<6 ORDER BY CASE WHEN n.kind IN('ride_reminder','ride_assigned','ride_changed','ride_removed','return_ready') THEN 0 WHEN n.kind='wallet_debt_reminder' THEN 2 ELSE 1 END,d.available_at,d.id FOR UPDATE OF d SKIP LOCKED LIMIT 50),
 claimed AS (UPDATE public.uniride_push_deliveries d SET status='sending',lease_until=now()+interval '2 minutes',lease_token=gen_random_uuid(),attempts=attempts+1 FROM picked p WHERE d.id=p.id RETURNING d.*)
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',d.id,'lease_token',d.lease_token,'attempts',d.attempts,'notification',to_jsonb(n),'subscription',jsonb_build_object('endpoint',s.endpoint,'keys',s.keys),'detailed',s.detailed) ORDER BY CASE WHEN n.kind IN('ride_reminder','ride_assigned','ride_changed','ride_removed','return_ready') THEN 0 WHEN n.kind='wallet_debt_reminder' THEN 2 ELSE 1 END,d.available_at,d.id),'[]') INTO output
 FROM claimed d JOIN public.uniride_notifications n ON n.id=d.notification_id JOIN public.uniride_push_subscriptions s ON s.id=d.subscription_id;
 RETURN output;
END; $claim$;
REVOKE ALL ON FUNCTION public.uniride_push_claim_v4() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_push_claim_v4() TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
