-- NEW, once after notification v4. Independent of financial cancellation.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.uniride_private_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), student_id uuid NOT NULL REFERENCES public.profiles(id),
 vehicle text NOT NULL CHECK(vehicle IN('van','taxi')), service_date date NOT NULL, requested_time time NOT NULL CHECK(requested_time<'24:00'),
 passengers integer NOT NULL CHECK(passengers BETWEEN 1 AND 30), pickup text NOT NULL CHECK(length(pickup) BETWEEN 1 AND 300),
 destination text NOT NULL CHECK(length(destination) BETWEEN 1 AND 300), phone text NOT NULL CHECK(length(phone) BETWEEN 5 AND 40),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=1000), status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','accepted','rejected','completed')),
 admin_note text NOT NULL DEFAULT '' CHECK(length(admin_note)<=1000), version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX private_requests_owner_v6 ON public.uniride_private_requests(student_id,created_at DESC,id DESC);
ALTER TABLE public.uniride_private_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_private_requests FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.uniride_operations_v6(p_action text,p_payload jsonb,p_key uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); role_name text; ledger public.uniride_operation_keys_v1%ROWTYPE; item public.uniride_private_requests%ROWTYPE; output jsonb; page integer; uid uuid; nid uuid;
BEGIN
 SELECT role INTO role_name FROM public.profiles WHERE id=actor;
 IF actor IS NULL OR role_name IS NULL OR role_name NOT IN('admin','student') OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF p_action='private-list' THEN
  page:=COALESCE((p_payload->>'page')::integer,0); IF page<0 OR page>99999 THEN RAISE EXCEPTION 'صفحة غير صالحة.'; END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.id DESC),'[]') INTO output FROM
  (SELECT q.*,p.full_name FROM public.uniride_private_requests q JOIN public.profiles p ON p.id=q.student_id WHERE (role_name='admin' OR q.student_id=actor) ORDER BY q.created_at DESC,q.id DESC LIMIT 20 OFFSET page*20) r;
  RETURN jsonb_build_object('data',output,'count',(SELECT count(*) FROM public.uniride_private_requests WHERE role_name='admin' OR student_id=actor),'page',page,'pageSize',20);
 END IF;
 IF p_action NOT IN('private-create','private-status','announcement','push-retry') OR p_action IS NULL OR p_key IS NULL THEN RAISE EXCEPTION 'عملية غير صالحة.'; END IF;
 IF p_action<>'private-create' AND role_name<>'admin' OR p_action='private-create' AND role_name<>'student' THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ops-v6:'||actor::text,0));
 SELECT * INTO ledger FROM public.uniride_operation_keys_v1 WHERE operation_key=p_key;
 IF FOUND THEN
  IF ledger.actor_id<>actor OR ledger.action<>p_action OR ledger.payload<>p_payload THEN RAISE EXCEPTION 'مفتاح العملية مستخدم لطلب مختلف.'; END IF;
  RETURN ledger.result;
 END IF;
 INSERT INTO public.uniride_operation_keys_v1(operation_key,actor_id,action,payload) VALUES(p_key,actor,p_action,p_payload);
 IF p_action='private-create' THEN
  IF (p_payload->>'service_date')::date<(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date OR (p_payload->>'service_date')::date>(clock_timestamp() AT TIME ZONE 'Asia/Damascus')::date+90 OR ((p_payload->>'service_date')::date+(p_payload->>'requested_time')::time) AT TIME ZONE 'Asia/Damascus'<=clock_timestamp() THEN RAISE EXCEPTION 'اختر موعدًا مستقبليًا خلال التسعين يومًا القادمة.'; END IF;
  IF (SELECT count(*) FROM public.uniride_private_requests WHERE student_id=actor AND created_at>now()-interval '1 hour')>=5 THEN RAISE EXCEPTION 'وصلت إلى حد الطلبات خلال الساعة. انتظر أو تواصل مع المشرف.'; END IF;
  INSERT INTO public.uniride_private_requests(student_id,vehicle,service_date,requested_time,passengers,pickup,destination,phone,note)
  VALUES(actor,p_payload->>'vehicle',(p_payload->>'service_date')::date,(p_payload->>'requested_time')::time,(p_payload->>'passengers')::integer,btrim(p_payload->>'pickup'),btrim(p_payload->>'destination'),btrim(p_payload->>'phone'),COALESCE(p_payload->>'note','')) RETURNING * INTO item;
  PERFORM public.uniride_admin_emit_v4('private_new',jsonb_build_object('request_id',item.id,'student',(SELECT full_name FROM public.profiles WHERE id=actor),'service_date',item.service_date,'vehicle',item.vehicle),'private:'||item.id::text,now()+interval '2 days');
 ELSIF p_action='private-status' THEN
  SELECT * INTO item FROM public.uniride_private_requests WHERE id=(p_payload->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR item.version IS DISTINCT FROM (p_payload->>'version')::integer THEN RAISE EXCEPTION 'تغير الطلب. حدّث القائمة.'; END IF;
  IF p_payload->>'status' NOT IN('accepted','rejected','completed') OR item.status IN('rejected','completed') OR p_payload->>'status'='completed' AND item.status<>'accepted' THEN RAISE EXCEPTION 'انتقال حالة غير صالح.'; END IF;
  UPDATE public.uniride_private_requests SET status=p_payload->>'status',admin_note=COALESCE(p_payload->>'admin_note',''),version=version+1,updated_at=now() WHERE id=item.id RETURNING * INTO item;
  PERFORM public.uniride_emit_v4(item.student_id,'private_changed',jsonb_build_object('request_id',item.id,'service_date',item.service_date,'status',item.status,'note',item.admin_note),'private:'||item.id::text,now()+interval '2 days');
 ELSIF p_action='announcement' THEN
  IF length(btrim(p_payload->>'title')) NOT BETWEEN 1 AND 100 OR length(btrim(p_payload->>'body')) NOT BETWEEN 1 AND 1000 OR p_payload->>'title' IS NULL OR p_payload->>'body' IS NULL THEN RAISE EXCEPTION 'عنوان التنويه أو نصه غير صالح.'; END IF;
  IF EXISTS(SELECT 1 FROM public.uniride_operation_keys_v1 WHERE actor_id=actor AND action='announcement' AND operation_key<>p_key AND created_at>now()-interval '1 minute') THEN RAISE EXCEPTION 'انتظر دقيقة بين التنويهات العامة.'; END IF;
  FOR uid IN SELECT id FROM public.profiles WHERE role='student' LOOP
   PERFORM public.uniride_emit_v4(uid,'announcement',jsonb_build_object('title',btrim(p_payload->>'title'),'body',btrim(p_payload->>'body')),'announcement:'||p_key::text,now()+interval '2 days');
  END LOOP;
  output:=jsonb_build_object('saved',true);
 ELSE
  UPDATE public.uniride_push_deliveries d SET status='pending',attempts=0,available_at=now(),lease_token=NULL,lease_until=NULL
  FROM public.uniride_notifications n,public.uniride_push_subscriptions s
  WHERE d.notification_id=n.id AND d.subscription_id=s.id AND s.active AND s.recipient_id=n.recipient_id AND n.expires_at>now() AND n.superseded_at IS NULL
  AND d.status='failed' AND COALESCE(d.last_code,0) NOT IN(400,401,403,404,410,413);
  GET DIAGNOSTICS page=ROW_COUNT;output:=jsonb_build_object('saved',true,'retried',page);
 END IF;
 IF output IS NULL THEN output:=jsonb_build_object('saved',true,'request',to_jsonb(item)); END IF;
 UPDATE public.uniride_operation_keys_v1 SET result=output WHERE operation_key=p_key;
 RETURN output;
END $$;
REVOKE ALL ON FUNCTION public.uniride_operations_v6(text,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_operations_v6(text,jsonb,uuid) TO authenticated;
CREATE FUNCTION public.uniride_push_bind_v6(p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); sub public.uniride_push_subscriptions%ROWTYPE; device uuid;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role IN('admin','student')) THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 device:=(p_payload->>'device_id')::uuid; IF device IS NULL THEN RAISE EXCEPTION 'جهاز غير صالح.'; END IF;
 -- Possession proof: endpoint AND both browser subscription keys must match.
 -- No endpoint or key is returned to the caller; another device cannot be bound
 -- merely by guessing its device ID or supplying a foreign recipient ID.
 PERFORM pg_advisory_xact_lock(hashtextextended('push-bind-v6',0));
 SELECT * INTO sub FROM public.uniride_push_subscriptions WHERE endpoint=p_payload->>'endpoint' AND device_id=device FOR UPDATE;
 IF NOT FOUND OR sub.keys->>'auth' IS DISTINCT FROM p_payload->'keys'->>'auth' OR sub.keys->>'p256dh' IS DISTINCT FROM p_payload->'keys'->>'p256dh' THEN RAISE EXCEPTION 'اشتراك الجهاز غير معروف. فعّل إشعاراته من الإعدادات.'; END IF;
 IF (sub.recipient_id<>actor OR NOT sub.active) AND (SELECT count(*) FROM public.uniride_push_subscriptions WHERE recipient_id=actor AND active)>=8 THEN RAISE EXCEPTION 'وصل الحساب إلى حد الأجهزة.'; END IF;
 UPDATE public.uniride_push_deliveries SET status='cancelled',lease_token=NULL,lease_until=NULL WHERE subscription_id=sub.id AND status IN('pending','sending') AND sub.recipient_id<>actor;
 UPDATE public.uniride_push_subscriptions SET device_id=gen_random_uuid(),active=false,updated_at=now() WHERE recipient_id=actor AND device_id=device AND id<>sub.id;
 UPDATE public.uniride_push_subscriptions SET recipient_id=actor,active=true,updated_at=now() WHERE id=sub.id;
 RETURN jsonb_build_object('saved',true);
END $$;
REVOKE ALL ON FUNCTION public.uniride_push_bind_v6(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_push_bind_v6(jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.uniride_push_claim_v4() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $claim$
DECLARE output jsonb;
BEGIN
 PERFORM public.uniride_reminders_v4();
 UPDATE public.uniride_push_deliveries SET status='failed',lease_token=NULL,lease_until=NULL WHERE status='sending' AND lease_until<now() AND attempts>=6;
 UPDATE public.uniride_push_deliveries d SET status='cancelled',lease_token=NULL FROM public.uniride_notifications n,public.uniride_push_subscriptions s
 WHERE d.notification_id=n.id AND d.subscription_id=s.id AND d.status IN('pending','sending') AND (n.expires_at<=now() OR n.superseded_at IS NOT NULL OR NOT s.active OR n.recipient_id<>s.recipient_id);
 WITH picked AS (SELECT id FROM public.uniride_push_deliveries WHERE (status='pending' AND available_at<=now() OR status='sending' AND lease_until<now()) AND attempts<6 ORDER BY available_at,id FOR UPDATE SKIP LOCKED LIMIT 50),
 claimed AS (UPDATE public.uniride_push_deliveries d SET status='sending',lease_until=now()+interval '2 minutes',lease_token=gen_random_uuid(),attempts=attempts+1 FROM picked p WHERE d.id=p.id RETURNING d.*)
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',d.id,'lease_token',d.lease_token,'attempts',d.attempts,'notification',to_jsonb(n),'subscription',jsonb_build_object('endpoint',s.endpoint,'keys',s.keys),'detailed',s.detailed)),'[]') INTO output
 FROM claimed d JOIN public.uniride_notifications n ON n.id=d.notification_id JOIN public.uniride_push_subscriptions s ON s.id=d.subscription_id;
 RETURN output;
END; $claim$;
COMMIT;
