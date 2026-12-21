-- NEW, run ONCE AFTER return planning v3, as postgres. No historical backfill.
-- Does not replace installed business RPCs or edit rides/balances/bookings.
-- Adds transactional notification triggers; deploy/configure worker separately.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='2min';
DO $guard$ BEGIN
 IF to_regclass('public.return_plans') IS NULL THEN RAISE EXCEPTION 'Apply planning v3 first.'; END IF;
 IF to_regclass('public.uniride_notifications') IS NOT NULL THEN RAISE EXCEPTION 'Notifications v4 already exists. Do not rerun.'; END IF;
END; $guard$;

CREATE TABLE public.uniride_push_subscriptions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 device_id uuid NOT NULL, endpoint text NOT NULL UNIQUE CHECK(length(endpoint)<=2048), keys jsonb NOT NULL,
 detailed boolean NOT NULL DEFAULT true, active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(recipient_id,device_id)
);
CREATE TABLE public.uniride_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL, context jsonb NOT NULL, scope_key text NOT NULL, event_key text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 read_at timestamptz, superseded_at timestamptz
);
CREATE INDEX notifications_inbox_v4 ON public.uniride_notifications(recipient_id,created_at DESC,id DESC);
CREATE INDEX notifications_unread_v4 ON public.uniride_notifications(recipient_id) WHERE read_at IS NULL;
CREATE INDEX notifications_scope_v4 ON public.uniride_notifications(recipient_id,scope_key) WHERE superseded_at IS NULL;
CREATE TABLE public.uniride_push_deliveries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), notification_id uuid NOT NULL REFERENCES public.uniride_notifications(id) ON DELETE CASCADE,
 subscription_id uuid NOT NULL REFERENCES public.uniride_push_subscriptions(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','sending','sent','failed','cancelled')),
 attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(),
 lease_token uuid, lease_until timestamptz, last_code integer, sent_at timestamptz, UNIQUE(notification_id,subscription_id)
);
CREATE INDEX push_pending_v4 ON public.uniride_push_deliveries(available_at) WHERE status IN('pending','sending');
ALTER TABLE public.uniride_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_push_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_push_subscriptions,public.uniride_notifications,public.uniride_push_deliveries FROM PUBLIC,anon,authenticated;
-- Inbox read only; keys/endpoints/queue are never exposed via table grants.
GRANT SELECT ON public.uniride_notifications TO authenticated;
CREATE POLICY notification_own_v4 ON public.uniride_notifications FOR SELECT TO authenticated USING(recipient_id=auth.uid() AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role IN('admin','student') AND (kind='test' OR COALESCE(context->>'audience','student')=p.role)));

CREATE FUNCTION public.uniride_emit_v4(p_recipient uuid,p_kind text,p_context jsonb,p_scope text,p_expires timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $emit$
DECLARE nid uuid; ek text:=p_recipient::text||':'||p_scope||':'||COALESCE(p_context->>'once_key',txid_current()::text);
BEGIN
 IF p_expires<=clock_timestamp() OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_recipient AND role IN('admin','student')) THEN RETURN; END IF;
 INSERT INTO public.uniride_notifications(recipient_id,kind,context,scope_key,event_key,expires_at)
 VALUES(p_recipient,p_kind,p_context,p_scope,ek,p_expires)
 ON CONFLICT(event_key) DO UPDATE SET
   kind=CASE WHEN uniride_notifications.kind='ride_assigned' AND EXCLUDED.kind='ride_changed' THEN 'ride_assigned' ELSE EXCLUDED.kind END,
   context=EXCLUDED.context||jsonb_strip_nulls(jsonb_build_object('old_bus',uniride_notifications.context->'old_bus','old_departure',uniride_notifications.context->'old_departure')),expires_at=EXCLUDED.expires_at
 RETURNING id INTO nid;
 UPDATE public.uniride_notifications SET superseded_at=now() WHERE recipient_id=p_recipient AND scope_key=p_scope AND id<>nid AND superseded_at IS NULL;
 UPDATE public.uniride_push_deliveries d SET status='cancelled',lease_token=NULL,lease_until=NULL
 FROM public.uniride_notifications n WHERE d.notification_id=n.id AND n.recipient_id=p_recipient AND n.scope_key=p_scope AND n.id<>nid AND d.status IN('pending','sending');
 INSERT INTO public.uniride_push_deliveries(notification_id,subscription_id)
 SELECT nid,id FROM public.uniride_push_subscriptions WHERE recipient_id=p_recipient AND active
 ON CONFLICT DO NOTHING;
END; $emit$;
CREATE FUNCTION public.uniride_admin_emit_v4(p_kind text,p_context jsonb,p_scope text,p_expires timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $admins$
DECLARE uid uuid;
BEGIN
 FOR uid IN SELECT id FROM public.profiles WHERE role='admin' AND id IS DISTINCT FROM auth.uid() LOOP
   PERFORM public.uniride_emit_v4(uid,p_kind,p_context||jsonb_build_object('audience','admin'),p_scope,p_expires);
 END LOOP;
END; $admins$;
CREATE FUNCTION public.uniride_ride_context_v4(p_ride uuid,p_student uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $context$
 SELECT jsonb_strip_nulls(jsonb_build_object('ride_id',r.id,'service_date',r.date,'departure',r.time,
 'route_type',r.route_type,'bus',b.name,'driver',b.driver_name,'university',u.name,'eta',s.eta,'note',s.note))
 FROM public.rides r JOIN public.buses b ON b.id=r.bus_id JOIN public.profiles p ON p.id=p_student
 LEFT JOIN public.universities u ON u.id=p.university_id
 LEFT JOIN public.ride_university_stops s ON s.ride_id=r.id AND s.university_id=p.university_id WHERE r.id=p_ride;
$context$;

-- Deferred triggers read FINAL transactional state (including saved campus stops).
CREATE FUNCTION public.uniride_assignment_event_v4() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $assignment$
DECLARE sid uuid; rid uuid; r public.rides%ROWTYPE; ctx jsonb; scope text; kind text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.ride_id IS NOT DISTINCT FROM OLD.ride_id AND NEW.student_id IS NOT DISTINCT FROM OLD.student_id THEN RETURN NULL; END IF;
 sid:=CASE WHEN TG_OP='DELETE' THEN OLD.student_id ELSE NEW.student_id END;
 rid:=CASE WHEN TG_OP='DELETE' THEN OLD.ride_id ELSE NEW.ride_id END;
 SELECT * INTO r FROM public.rides WHERE id=rid; IF NOT FOUND THEN RETURN NULL; END IF;
 IF TG_OP<>'DELETE' AND NOT EXISTS(SELECT 1 FROM public.ride_students WHERE ride_id=rid AND student_id=sid) THEN RETURN NULL; END IF;
 IF TG_OP='DELETE' AND EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides tr ON tr.id=rs.ride_id WHERE rs.student_id=sid AND tr.date=r.date AND tr.route_type=r.route_type) THEN RETURN NULL; END IF;
 ctx:=public.uniride_ride_context_v4(rid,sid); scope:='assignment:'||sid::text||':'||r.date::text||':'||r.route_type;
 kind:=CASE WHEN TG_OP='DELETE' THEN 'ride_removed' WHEN TG_OP='UPDATE' THEN 'ride_changed' ELSE 'ride_assigned' END;
 IF TG_OP='UPDATE' THEN ctx:=COALESCE((SELECT jsonb_build_object('old_bus',b.name,'old_departure',tr.time) FROM public.rides tr JOIN public.buses b ON b.id=tr.bus_id WHERE tr.id=OLD.ride_id),'{}')||ctx; END IF;
 PERFORM public.uniride_emit_v4(sid,kind,ctx,scope,((r.date+GREATEST(r.time,COALESCE((ctx->>'eta')::time,r.time))) AT TIME ZONE 'Asia/Damascus')+interval '30 minutes');
 IF TG_OP<>'DELETE' AND r.route_type='return' THEN
   UPDATE public.uniride_notifications SET superseded_at=now() WHERE scope_key='ready:'||sid::text||':'||r.date::text AND superseded_at IS NULL;
 END IF;
 RETURN NULL;
END; $assignment$;
CREATE CONSTRAINT TRIGGER notification_assignment_v4 AFTER INSERT OR UPDATE OR DELETE ON public.ride_students DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.uniride_assignment_event_v4();

CREATE FUNCTION public.uniride_schedule_event_v4() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $schedule$
DECLARE rid uuid; sid uuid; uid uuid; ctx jsonb; r public.rides%ROWTYPE; oldctx jsonb:='{}';
BEGIN
 IF TG_TABLE_NAME='rides' THEN
   IF NEW.time IS NOT DISTINCT FROM OLD.time AND NEW.date IS NOT DISTINCT FROM OLD.date AND NEW.bus_id IS NOT DISTINCT FROM OLD.bus_id AND NEW.route_type IS NOT DISTINCT FROM OLD.route_type THEN RETURN NULL; END IF;
   rid:=NEW.id; SELECT jsonb_build_object('old_bus',name,'old_departure',OLD.time) INTO oldctx FROM public.buses WHERE id=OLD.bus_id;
 ELSE
   rid:=CASE WHEN TG_OP='DELETE' THEN OLD.ride_id ELSE NEW.ride_id END;
   uid:=CASE WHEN TG_OP='DELETE' THEN OLD.university_id ELSE NEW.university_id END;
   IF TG_OP='UPDATE' AND to_jsonb(NEW)-'updated_at' IS NOT DISTINCT FROM to_jsonb(OLD)-'updated_at' THEN RETURN NULL; END IF;
 END IF;
 SELECT * INTO r FROM public.rides WHERE id=rid; IF NOT FOUND THEN RETURN NULL; END IF;
 FOR sid IN SELECT rs.student_id FROM public.ride_students rs JOIN public.profiles p ON p.id=rs.student_id WHERE rs.ride_id=rid AND (uid IS NULL OR p.university_id=uid) LOOP
   ctx:=public.uniride_ride_context_v4(rid,sid);
   PERFORM public.uniride_emit_v4(sid,'ride_changed',COALESCE(oldctx,'{}')||ctx,'assignment:'||sid::text||':'||r.date::text||':'||r.route_type,((r.date+GREATEST(r.time,COALESCE((ctx->>'eta')::time,r.time))) AT TIME ZONE 'Asia/Damascus')+interval '30 minutes');
 END LOOP;
 RETURN NULL;
END; $schedule$;
CREATE CONSTRAINT TRIGGER notification_schedule_v4 AFTER UPDATE ON public.rides DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.uniride_schedule_event_v4();
CREATE CONSTRAINT TRIGGER notification_stops_v4 AFTER INSERT OR UPDATE OR DELETE ON public.ride_university_stops DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.uniride_schedule_event_v4();

CREATE FUNCTION public.uniride_bus_event_v4() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $bus$
DECLARE item record; ctx jsonb;
BEGIN
 IF NEW.name IS NOT DISTINCT FROM OLD.name AND NEW.driver_name IS NOT DISTINCT FROM OLD.driver_name THEN RETURN NULL; END IF;
 FOR item IN SELECT r.*,rs.student_id FROM public.rides r JOIN public.ride_students rs ON rs.ride_id=r.id WHERE r.bus_id=NEW.id AND r.date>=(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date LOOP
   ctx:=public.uniride_ride_context_v4(item.id,item.student_id);
   PERFORM public.uniride_emit_v4(item.student_id,'ride_changed',ctx||jsonb_build_object('old_bus',OLD.name),'assignment:'||item.student_id::text||':'||item.date::text||':'||item.route_type,((item.date+GREATEST(item.time,COALESCE((ctx->>'eta')::time,item.time))) AT TIME ZONE 'Asia/Damascus')+interval '30 minutes');
 END LOOP;
 RETURN NULL;
END; $bus$;
CREATE CONSTRAINT TRIGGER notification_bus_v4 AFTER UPDATE ON public.buses DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.uniride_bus_event_v4();

CREATE FUNCTION public.uniride_booking_event_v4() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $booking$
DECLARE ctx jsonb; days jsonb; gid text; kind text;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.status IS NOT DISTINCT FROM OLD.status OR OLD.status<>'pending' OR NEW.status NOT IN('approved','rejected')) THEN RETURN NULL; END IF;
 gid:=COALESCE(NEW.group_id::text,NEW.id::text);
 SELECT jsonb_agg(q.date ORDER BY q.date) INTO days FROM public.ride_requests q WHERE q.student_id=NEW.student_id AND (q.group_id=NEW.group_id OR NEW.group_id IS NULL AND q.id=NEW.id) AND q.status=NEW.status AND q.date>=(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date;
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
CREATE CONSTRAINT TRIGGER notification_booking_v4 AFTER INSERT OR UPDATE ON public.ride_requests DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.uniride_booking_event_v4();

CREATE FUNCTION public.uniride_other_event_v4() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $other$
DECLARE ctx jsonb; expiry timestamptz;
BEGIN
 IF TG_TABLE_NAME='wallet_transactions' THEN
   IF NEW.amount=0 THEN RETURN NULL; END IF;
   PERFORM public.uniride_emit_v4(NEW.student_id,'wallet_changed',jsonb_build_object('amount',NEW.amount,'description',NEW.description),'wallet:'||NEW.id::text,now()+interval '2 days');
 ELSIF TG_TABLE_NAME='return_candidates' THEN
   SELECT jsonb_build_object('student',p.full_name,'university',u.name,'service_date',NEW.date) INTO ctx FROM public.profiles p LEFT JOIN public.universities u ON u.id=p.university_id WHERE p.id=NEW.student_id;
   expiry:=(NEW.date+time '18:00') AT TIME ZONE 'Asia/Damascus';
   PERFORM public.uniride_admin_emit_v4('return_ready',ctx,'ready:'||NEW.student_id::text||':'||NEW.date::text,expiry);
   PERFORM public.uniride_emit_v4(NEW.student_id,'return_ready',ctx,'ready:'||NEW.student_id::text||':'||NEW.date::text,expiry);
 ELSE
   IF TG_OP='UPDATE' AND NEW.expected_finish IS NOT DISTINCT FROM OLD.expected_finish THEN RETURN NULL; END IF;
   SELECT jsonb_build_object('student',p.full_name,'university',u.name,'service_date',NEW.service_date,'expected_finish',NEW.expected_finish) INTO ctx FROM public.profiles p LEFT JOIN public.universities u ON u.id=p.university_id WHERE p.id=NEW.student_id;
   PERFORM public.uniride_admin_emit_v4('finish_changed',ctx,'finish:'||NEW.student_id::text||':'||NEW.service_date::text,(NEW.service_date+time '18:00') AT TIME ZONE 'Asia/Damascus');
 END IF;
 RETURN NULL;
END; $other$;
CREATE CONSTRAINT TRIGGER notification_wallet_v4 AFTER INSERT ON public.wallet_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.uniride_other_event_v4();
CREATE CONSTRAINT TRIGGER notification_ready_v4 AFTER INSERT ON public.return_candidates DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.uniride_other_event_v4();
CREATE CONSTRAINT TRIGGER notification_finish_v4 AFTER INSERT OR UPDATE ON public.return_preferences DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.uniride_other_event_v4();

-- Worker generates reminders; no browser timers, no automatic readiness changes.
CREATE FUNCTION public.uniride_reminders_v4() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $reminders$
DECLARE item record; ctx jsonb; due timestamptz; local_now timestamp:=clock_timestamp() AT TIME ZONE 'Asia/Damascus'; finish time;
BEGIN
 FOR item IN SELECT r.*,rs.student_id FROM public.rides r JOIN public.ride_students rs ON rs.ride_id=r.id
 WHERE r.date=local_now::date LOOP
   ctx:=public.uniride_ride_context_v4(item.id,item.student_id);
   due:=(item.date+CASE WHEN item.route_type='return' THEN COALESCE((ctx->>'eta')::time,item.time) ELSE item.time END) AT TIME ZONE 'Asia/Damascus';
   IF due>clock_timestamp() AND due<=clock_timestamp()+interval '30 minutes' THEN
     PERFORM public.uniride_emit_v4(item.student_id,'ride_reminder',ctx||jsonb_build_object('once_key',item.id::text||':'||due::text),'reminder:ride:'||item.id::text,due);
   END IF;
 END LOOP;
 IF local_now::time<'08:00' OR local_now::time>='18:00' THEN RETURN; END IF;
 FOR item IN SELECT DISTINCT rs.student_id FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id
 WHERE r.date=local_now::date AND r.route_type='go'
 AND NOT EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=rs.student_id AND date=local_now::date)
 AND NOT EXISTS(SELECT 1 FROM public.ride_students x JOIN public.rides tr ON tr.id=x.ride_id WHERE x.student_id=rs.student_id AND tr.date=local_now::date AND tr.route_type='return') LOOP
   finish:=public.uniride_expected_finish_v3(item.student_id,local_now::date);
   IF finish IS NOT NULL AND finish<=local_now::time AND finish>=(local_now-interval '15 minutes')::time THEN
     PERFORM public.uniride_emit_v4(item.student_id,'finish_reminder',jsonb_build_object('once_key',local_now::date::text,'service_date',local_now::date,'expected_finish',finish),'reminder:finish:'||local_now::date::text,LEAST((local_now::date+time '18:00') AT TIME ZONE 'Asia/Damascus',clock_timestamp()+interval '15 minutes'));
   END IF;
 END LOOP;
END; $reminders$;

CREATE FUNCTION public.uniride_notifications_v4(p_action text,p_payload jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $api$
DECLARE actor uuid:=auth.uid(); role_name text; device uuid; sub public.uniride_push_subscriptions%ROWTYPE; page integer; unread boolean; nid uuid; output jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role IN('admin','student')) THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 SELECT role INTO role_name FROM public.profiles WHERE id=actor;
 IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'طلب غير صالح.'; END IF;
 IF p_action='summary' THEN
   RETURN jsonb_build_object('unread',(SELECT count(*) FROM public.uniride_notifications WHERE recipient_id=actor AND (kind='test' OR COALESCE(context->>'audience','student')=role_name) AND read_at IS NULL));
 ELSIF p_action='list' THEN
   page:=COALESCE((p_payload->>'page')::integer,0); unread:=COALESCE((p_payload->>'unread')::boolean,false);
   IF page<0 OR page>99999 THEN RAISE EXCEPTION 'صفحة غير صالحة.'; END IF;
   SELECT COALESCE(jsonb_agg(to_jsonb(n) ORDER BY n.created_at DESC,n.id DESC),'[]') INTO output FROM
   (SELECT id,kind,context,scope_key,created_at,expires_at,read_at,superseded_at FROM public.uniride_notifications WHERE recipient_id=actor AND (kind='test' OR COALESCE(context->>'audience','student')=role_name) AND (NOT unread OR read_at IS NULL) ORDER BY created_at DESC,id DESC LIMIT 20 OFFSET page*20) n;
   RETURN jsonb_build_object('data',output,'page',page,'pageSize',20,'count',(SELECT count(*) FROM public.uniride_notifications WHERE recipient_id=actor AND (kind='test' OR COALESCE(context->>'audience','student')=role_name) AND (NOT unread OR read_at IS NULL)),'unread',(SELECT count(*) FROM public.uniride_notifications WHERE recipient_id=actor AND (kind='test' OR COALESCE(context->>'audience','student')=role_name) AND read_at IS NULL));
 ELSIF p_action='read' THEN
   UPDATE public.uniride_notifications SET read_at=COALESCE(read_at,now()) WHERE recipient_id=actor AND id=(p_payload->>'id')::uuid;
   RETURN jsonb_build_object('saved',true);
 ELSIF p_action='read-all' THEN
   UPDATE public.uniride_notifications SET read_at=now() WHERE recipient_id=actor AND read_at IS NULL;
   RETURN jsonb_build_object('saved',true);
 END IF;
 IF p_action NOT IN('subscribe','unsubscribe','status','privacy','test') OR p_action IS NULL THEN RAISE EXCEPTION 'عملية غير صالحة.'; END IF;
 device:=(p_payload->>'device_id')::uuid; IF device IS NULL THEN RAISE EXCEPTION 'جهاز غير صالح.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('push:'||actor::text,0));
 SELECT * INTO sub FROM public.uniride_push_subscriptions WHERE recipient_id=actor AND device_id=device FOR UPDATE;
 IF p_action='status' THEN RETURN jsonb_build_object('active',COALESCE(sub.active,false),'detailed',COALESCE(sub.detailed,true)); END IF;
 IF p_action='unsubscribe' THEN
   UPDATE public.uniride_push_subscriptions SET active=false,updated_at=now() WHERE recipient_id=actor AND device_id=device;
   UPDATE public.uniride_push_deliveries SET status='cancelled',lease_token=NULL WHERE subscription_id=sub.id AND status IN('pending','sending');
 ELSIF p_action='subscribe' THEN
   IF p_payload->>'endpoint' IS NULL OR length(p_payload->>'endpoint')>2048 OR length((p_payload->'keys')::text)>250 OR (p_payload->>'endpoint') !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-zA-Z0-9.-]+\.push\.apple\.com|[a-zA-Z0-9.-]+\.notify\.windows\.com)/' OR COALESCE(p_payload->'keys'->>'p256dh','') !~ '^[A-Za-z0-9_-]{87}=?$' OR COALESCE(p_payload->'keys'->>'auth','') !~ '^[A-Za-z0-9_-]{22}(==)?$' OR jsonb_typeof(p_payload->'detailed') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'اشتراك غير صالح.'; END IF;
   IF EXISTS(SELECT 1 FROM public.uniride_push_subscriptions WHERE endpoint=p_payload->>'endpoint' AND (recipient_id<>actor OR device_id<>device)) THEN RAISE EXCEPTION 'أوقف إشعارات هذا الجهاز ثم أعد تفعيلها للحساب الحالي.'; END IF;
   IF NOT COALESCE(sub.active,false) AND (SELECT count(*) FROM public.uniride_push_subscriptions WHERE recipient_id=actor AND active)>=8 THEN RAISE EXCEPTION 'وصلت إلى حد الأجهزة. أوقف إشعارات أحد أجهزتك أولًا.'; END IF;
   INSERT INTO public.uniride_push_subscriptions(recipient_id,device_id,endpoint,keys,detailed) VALUES(actor,device,p_payload->>'endpoint',p_payload->'keys',(p_payload->>'detailed')::boolean)
   ON CONFLICT(recipient_id,device_id) DO UPDATE SET endpoint=EXCLUDED.endpoint,keys=EXCLUDED.keys,detailed=EXCLUDED.detailed,active=true,updated_at=now();
 ELSIF p_action='privacy' THEN
   IF jsonb_typeof(p_payload->'detailed') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'خيار غير صالح.'; END IF;
   UPDATE public.uniride_push_subscriptions SET detailed=(p_payload->>'detailed')::boolean,updated_at=now() WHERE recipient_id=actor AND device_id=device;
 ELSE
   IF NOT COALESCE(sub.active,false) THEN RAISE EXCEPTION 'فعّل إشعارات هذا الجهاز أولًا.'; END IF;
   IF EXISTS(SELECT 1 FROM public.uniride_notifications WHERE recipient_id=actor AND kind='test' AND created_at>now()-interval '1 minute') THEN RAISE EXCEPTION 'انتظر دقيقة قبل إعادة التجربة.'; END IF;
   INSERT INTO public.uniride_notifications(recipient_id,kind,context,scope_key,event_key,expires_at) VALUES(actor,'test',jsonb_build_object('audience',role_name),'test',gen_random_uuid()::text,now()+interval '5 minutes') RETURNING id INTO nid;
   INSERT INTO public.uniride_push_deliveries(notification_id,subscription_id) VALUES(nid,sub.id);
 END IF;
 RETURN jsonb_build_object('saved',true);
END; $api$;

-- Worker RPCs are restricted to service_role; never expose its credential to UI.
CREATE FUNCTION public.uniride_push_claim_v4() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $claim$
DECLARE output jsonb;
BEGIN
 PERFORM public.uniride_reminders_v4();
 UPDATE public.uniride_push_deliveries SET status='failed',lease_token=NULL,lease_until=NULL WHERE status='sending' AND lease_until<now() AND attempts>=6;
 UPDATE public.uniride_push_deliveries d SET status='cancelled',lease_token=NULL FROM public.uniride_notifications n,public.uniride_push_subscriptions s
 WHERE d.notification_id=n.id AND d.subscription_id=s.id AND d.status IN('pending','sending') AND (n.expires_at<=now() OR n.superseded_at IS NOT NULL OR NOT s.active OR n.recipient_id<>s.recipient_id);
 WITH picked AS (SELECT id FROM public.uniride_push_deliveries WHERE (status='pending' AND available_at<=now() OR status='sending' AND lease_until<now()) AND attempts<6 ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 10),
 claimed AS (UPDATE public.uniride_push_deliveries d SET status='sending',lease_until=now()+interval '2 minutes',lease_token=gen_random_uuid(),attempts=attempts+1 FROM picked p WHERE d.id=p.id RETURNING d.*)
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',d.id,'lease_token',d.lease_token,'attempts',d.attempts,'notification',to_jsonb(n),'subscription',jsonb_build_object('endpoint',s.endpoint,'keys',s.keys),'detailed',s.detailed)),'[]') INTO output
 FROM claimed d JOIN public.uniride_notifications n ON n.id=d.notification_id JOIN public.uniride_push_subscriptions s ON s.id=d.subscription_id;
 RETURN output;
END; $claim$;
CREATE FUNCTION public.uniride_push_check_v4(p_id uuid,p_token uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $check$
 SELECT EXISTS(SELECT 1 FROM public.uniride_push_deliveries d JOIN public.uniride_notifications n ON n.id=d.notification_id JOIN public.uniride_push_subscriptions s ON s.id=d.subscription_id WHERE d.id=p_id AND d.lease_token=p_token AND d.status='sending' AND d.lease_until>now() AND s.active AND s.recipient_id=n.recipient_id AND n.expires_at>now() AND n.superseded_at IS NULL
 AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=n.recipient_id AND p.role IN('admin','student') AND (n.kind='test' OR COALESCE(n.context->>'audience','student')=p.role))
 AND (n.kind NOT IN('ride_assigned','ride_changed','ride_reminder') OR EXISTS(SELECT 1 FROM public.ride_students rs WHERE rs.student_id=n.recipient_id AND rs.ride_id=(n.context->>'ride_id')::uuid AND public.uniride_ride_context_v4(rs.ride_id,rs.student_id)=n.context-'old_bus'-'old_departure'-'once_key'))
 AND (n.kind<>'finish_reminder' OR (NOT EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=n.recipient_id AND date=(n.context->>'service_date')::date) AND NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=n.recipient_id AND r.date=(n.context->>'service_date')::date AND r.route_type='return'))));
$check$;
CREATE FUNCTION public.uniride_push_finish_v4(p_id uuid,p_token uuid,p_code integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $finish$
DECLARE job public.uniride_push_deliveries%ROWTYPE;
BEGIN
 SELECT * INTO job FROM public.uniride_push_deliveries WHERE id=p_id AND lease_token=p_token AND status='sending' FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF p_code IN(404,410) THEN UPDATE public.uniride_push_subscriptions SET active=false,updated_at=now() WHERE id=job.subscription_id; END IF;
 UPDATE public.uniride_push_deliveries SET status=CASE WHEN p_code=499 THEN 'cancelled' WHEN p_code BETWEEN 200 AND 299 THEN 'sent' WHEN job.attempts>=6 OR p_code IN(400,401,403,404,410,413) THEN 'failed' ELSE 'pending' END,
 available_at=now()+make_interval(secs=>LEAST(3600,30*power(2,job.attempts)::integer)),last_code=p_code,
 sent_at=CASE WHEN p_code BETWEEN 200 AND 299 THEN now() END,lease_token=NULL,lease_until=NULL WHERE id=p_id;
END; $finish$;

REVOKE ALL ON FUNCTION public.uniride_emit_v4(uuid,text,jsonb,text,timestamptz),public.uniride_admin_emit_v4(text,jsonb,text,timestamptz),public.uniride_ride_context_v4(uuid,uuid),public.uniride_assignment_event_v4(),public.uniride_schedule_event_v4(),public.uniride_booking_event_v4(),public.uniride_other_event_v4(),public.uniride_notifications_v4(text,jsonb),public.uniride_push_claim_v4(),public.uniride_push_check_v4(uuid,uuid),public.uniride_push_finish_v4(uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.uniride_reminders_v4() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.uniride_bus_event_v4() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_notifications_v4(text,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_push_claim_v4(),public.uniride_push_check_v4(uuid,uuid),public.uniride_push_finish_v4(uuid,uuid,integer) TO service_role;
COMMIT;
