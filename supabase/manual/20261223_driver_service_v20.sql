-- Apply once after v19. Only rides INSERTED after this migration enter this workflow.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.uniride_service_rides_v20 (
 ride_id uuid PRIMARY KEY REFERENCES public.rides(id) ON DELETE CASCADE,
 registered_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.uniride_completions_v20 (
 ride_id uuid PRIMARY KEY REFERENCES public.rides(id) ON DELETE RESTRICT,
 driver_id uuid NOT NULL REFERENCES public.profiles(id),
 completed_at timestamptz NOT NULL DEFAULT now(),
 photo_path text, photo_received_at timestamptz
);
CREATE TABLE public.uniride_profile_extras_v20 (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 birthday date CHECK (birthday >= DATE '1900-01-01'),
 latitude numeric(10,7) CHECK (latitude BETWEEN -90 AND 90),
 longitude numeric(10,7) CHECK (longitude BETWEEN -180 AND 180),
 CHECK ((latitude IS NULL)=(longitude IS NULL))
);
CREATE TABLE public.uniride_birthday_cards_v20 (
 student_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
 year integer NOT NULL, shown_at timestamptz, PRIMARY KEY(student_id,year)
);
ALTER TABLE public.uniride_service_rides_v20 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_completions_v20 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_profile_extras_v20 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_birthday_cards_v20 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_service_rides_v20,public.uniride_completions_v20,public.uniride_profile_extras_v20,public.uniride_birthday_cards_v20 FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.uniride_service_ride_event_v20() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid;
BEGIN
 IF TG_OP='INSERT' THEN INSERT INTO public.uniride_service_rides_v20(ride_id) VALUES(NEW.id); END IF;
 IF EXISTS(SELECT 1 FROM public.uniride_service_rides_v20 WHERE ride_id=NEW.id) THEN
  SELECT driver_id INTO uid FROM public.uniride_driver_accounts_v17 WHERE bus_id=NEW.bus_id;
  IF uid IS NOT NULL THEN PERFORM public.uniride_emit_v4(uid,'driver_trip',jsonb_build_object('audience','driver','ride_id',NEW.id,'service_date',NEW.date,'departure',NEW.time,'route_type',NEW.route_type),'driver-trip:'||NEW.id,now()+interval '7 days'); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER service_ride_v20 AFTER INSERT OR UPDATE OF bus_id,date,time ON public.rides FOR EACH ROW EXECUTE FUNCTION public.uniride_service_ride_event_v20();

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('driver-arrivals','driver-arrivals',false,3145728,ARRAY['image/jpeg']) ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
CREATE FUNCTION public.uniride_can_upload_arrival_v20(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM public.rides r JOIN public.uniride_service_rides_v20 e ON e.ride_id=r.id JOIN public.uniride_driver_accounts_v17 a ON a.bus_id=r.bus_id JOIN public.profiles p ON p.id=a.driver_id WHERE a.driver_id=auth.uid() AND p.role='driver' AND r.route_type='go'
 AND p_name ~ ('^'||auth.uid()::text||'/'||r.id::text||'/[0-9a-f-]{36}\.jpg$') AND r.date+r.time<=now() AT TIME ZONE 'Asia/Damascus'
 AND NOT EXISTS(SELECT 1 FROM public.uniride_completions_v20 c WHERE c.ride_id=r.id));
$$;
REVOKE ALL ON FUNCTION public.uniride_can_upload_arrival_v20(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_can_upload_arrival_v20(text) TO authenticated,anon;
CREATE POLICY driver_arrival_insert_v20 ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='driver-arrivals' AND public.uniride_can_upload_arrival_v20(name));
CREATE POLICY driver_arrival_read_v20 ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='driver-arrivals' AND EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND (role='admin' OR (role='driver' AND (storage.foldername(name))[1]=auth.uid()::text)))
);
-- Restrictive guards prevent unrelated broad bucket policies from exposing evidence.
CREATE POLICY driver_arrival_read_guard_v20 ON storage.objects AS RESTRICTIVE FOR SELECT TO PUBLIC USING (
 bucket_id<>'driver-arrivals' OR EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND (role='admin' OR (role='driver' AND (storage.foldername(name))[1]=auth.uid()::text)))
);
CREATE POLICY driver_arrival_write_guard_v20 ON storage.objects AS RESTRICTIVE FOR INSERT TO PUBLIC WITH CHECK(bucket_id<>'driver-arrivals' OR public.uniride_can_upload_arrival_v20(name));
CREATE POLICY driver_arrival_update_guard_v20 ON storage.objects AS RESTRICTIVE FOR UPDATE TO PUBLIC USING(bucket_id<>'driver-arrivals') WITH CHECK(bucket_id<>'driver-arrivals');
CREATE POLICY driver_arrival_delete_guard_v20 ON storage.objects AS RESTRICTIVE FOR DELETE TO PUBLIC USING(bucket_id<>'driver-arrivals');

CREATE FUNCTION public.uniride_driver_read_v20(p_admin boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; trips jsonb; actor uuid:=auth.uid();
BEGIN
 result:=public.uniride_driver_read_v19(p_admin);
 IF p_admin THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('ride_id',c.ride_id,'driver_id',c.driver_id,'completed_at',c.completed_at,'photo_received_at',c.photo_received_at,'photo_path',c.photo_path,'route_type',r.route_type,'date',r.date,'bus_name',b.name) ORDER BY c.completed_at DESC),'[]') INTO trips
  FROM public.uniride_completions_v20 c JOIN public.rides r ON r.id=c.ride_id JOIN public.buses b ON b.id=r.bus_id;
  RETURN result||jsonb_build_object('completions',trips);
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'date',r.date,'time',r.time,'route_type',r.route_type,
 'completed',c.ride_id IS NOT NULL,'completed_at',c.completed_at,'photo_received_at',c.photo_received_at,
 'can_complete',r.date+r.time<=now() AT TIME ZONE 'Asia/Damascus',
 'students',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',p.full_name,'university',u.name,'latitude',x.latitude,'longitude',x.longitude) ORDER BY u.name,p.full_name),'[]') FROM public.ride_students rs JOIN public.profiles p ON p.id=rs.student_id LEFT JOIN public.universities u ON u.id=p.university_id LEFT JOIN public.uniride_profile_extras_v20 x ON x.user_id=p.id WHERE rs.ride_id=r.id),
 'universities',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',v.name,'students',v.count,'eta',v.eta) ORDER BY v.position NULLS LAST,v.name),'[]') FROM (
 SELECT u.name,count(*) count,s.eta,s.position FROM public.ride_students rs JOIN public.profiles p ON p.id=rs.student_id LEFT JOIN public.universities u ON u.id=p.university_id LEFT JOIN public.ride_university_stops s ON s.ride_id=r.id AND s.university_id=p.university_id WHERE rs.ride_id=r.id GROUP BY u.id,u.name,s.eta,s.position) v)
 ) ORDER BY r.date,r.time,r.id),'[]') INTO trips
 FROM public.rides r JOIN public.uniride_service_rides_v20 e ON e.ride_id=r.id JOIN public.uniride_driver_accounts_v17 a ON a.bus_id=r.bus_id LEFT JOIN public.uniride_completions_v20 c ON c.ride_id=r.id WHERE a.driver_id=actor;
 IF result->'account'<>'null'::jsonb THEN
  SELECT jsonb_set(result,'{account,buses}',jsonb_build_object('id',b.id,'name',b.name,'driver_name',b.driver_name,'capacity',b.capacity,'plate_number',d.plate_number,'phone',d.phone)) INTO result FROM public.uniride_driver_accounts_v17 acct JOIN public.buses b ON b.id=acct.bus_id LEFT JOIN public.uniride_bus_details d ON d.bus_id=b.id WHERE acct.driver_id=actor;
 END IF;
 RETURN result||jsonb_build_object('rides',trips);
END $$;

CREATE FUNCTION public.uniride_driver_admin_list_v20() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE output jsonb; drivers jsonb; buses jsonb;
BEGIN
 output:=public.uniride_driver_admin_list_v18();
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'full_name',p.full_name,'phone',p.phone,'email',u.email,'bus_id',a.bus_id,'bus_name',b.name,'trip_wage',a.trip_wage) ORDER BY p.full_name),'[]') INTO drivers FROM public.profiles p JOIN auth.users u ON u.id=p.id LEFT JOIN public.uniride_driver_accounts_v17 a ON a.driver_id=p.id LEFT JOIN public.buses b ON b.id=a.bus_id WHERE p.role='driver';
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'driver_name',b.driver_name,'capacity',b.capacity,'plate_number',d.plate_number,'phone',d.phone) ORDER BY b.name),'[]') INTO buses FROM public.buses b LEFT JOIN public.uniride_bus_details d ON d.bus_id=b.id;
 RETURN jsonb_build_object('drivers',drivers,'buses',buses);
END $$;
REVOKE ALL ON FUNCTION public.uniride_driver_admin_list_v20() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_driver_admin_list_v20() TO authenticated;

CREATE FUNCTION public.uniride_arrival_photo_v20(p_ride uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE path text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 SELECT photo_path INTO path FROM public.uniride_completions_v20 WHERE ride_id=p_ride;
 IF path IS NULL THEN RAISE EXCEPTION 'لا توجد صورة وصول لهذه الرحلة.'; END IF;
 RETURN jsonb_build_object('photo_path',path);
END $$;
REVOKE ALL ON FUNCTION public.uniride_arrival_photo_v20(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_arrival_photo_v20(uuid) TO authenticated;

CREATE FUNCTION public.uniride_driver_complete_v20(p_payload jsonb,p_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); a public.uniride_driver_accounts_v17%ROWTYPE; r public.rides%ROWTYPE; prior public.uniride_driver_operations_v19%ROWTYPE; c public.uniride_completions_v20%ROWTYPE; uploaded timestamptz; path text; output jsonb; uid uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='driver') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF p_key IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('ride_id','expected_wage','photo_path')) THEN RAISE EXCEPTION 'طلب غير صالح.'; END IF;
 PERFORM pg_advisory_xact_lock(19711219,19);
 SELECT * INTO prior FROM public.uniride_driver_operations_v19 WHERE key=p_key;
 IF FOUND THEN IF prior.actor<>actor OR prior.action<>'driver-complete-v20' OR prior.payload<>p_payload THEN RAISE EXCEPTION 'مفتاح العملية مستخدم لطلب مختلف.'; END IF; RETURN prior.result; END IF;
 SELECT * INTO a FROM public.uniride_driver_accounts_v17 WHERE driver_id=actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'حسابك غير مرتبط بباص.'; END IF;
 SELECT * INTO r FROM public.rides WHERE id=(p_payload->>'ride_id')::uuid FOR UPDATE;
 IF NOT FOUND OR r.bus_id<>a.bus_id OR NOT EXISTS(SELECT 1 FROM public.uniride_service_rides_v20 WHERE ride_id=r.id) THEN RAISE EXCEPTION 'هذه الرحلة ليست ضمن رحلاتك في الإصدار الجديد.'; END IF;
 SELECT * INTO c FROM public.uniride_completions_v20 WHERE ride_id=r.id;
 IF FOUND THEN RETURN jsonb_build_object('ride_id',r.id,'completed_at',c.completed_at,'already_completed',true,'credited',r.route_type='return'); END IF;
 IF r.date+r.time>now() AT TIME ZONE 'Asia/Damascus' THEN RAISE EXCEPTION 'لا يمكنك إكمال الرحلة قبل موعدها.'; END IF;
 IF r.route_type='go' THEN
  path:=p_payload->>'photo_path';
  IF path IS NULL OR path !~ ('^'||actor::text||'/'||r.id::text||'/[0-9a-f-]{36}\.jpg$') THEN RAISE EXCEPTION 'التقط صورة الوصول من الكاميرا أولًا.'; END IF;
  SELECT created_at INTO uploaded FROM storage.objects WHERE bucket_id='driver-arrivals' AND name=path;
  IF NOT FOUND OR uploaded<now()-interval '10 minutes' OR uploaded>now()+interval '1 minute' THEN RAISE EXCEPTION 'أعد التقاط صورة حديثة للوصول.'; END IF;
 ELSIF r.route_type='return' THEN
  IF a.trip_wage<=0 OR (p_payload->>'expected_wage')::numeric IS DISTINCT FROM a.trip_wage THEN RAISE EXCEPTION 'راجع أجرة العودة الحالية قبل التأكيد.'; END IF;
  INSERT INTO public.uniride_driver_transactions_v17(bus_id,kind,amount,ride_id,note,created_by) VALUES(a.bus_id,'trip_wage',a.trip_wage,r.id,'أجرة إكمال رحلة العودة بتاريخ '||r.date,actor);
 ELSE RAISE EXCEPTION 'نوع رحلة غير صالح.';
 END IF;
 INSERT INTO public.uniride_completions_v20(ride_id,driver_id,photo_path,photo_received_at) VALUES(r.id,actor,path,uploaded) RETURNING * INTO c;
 output:=jsonb_build_object('ride_id',r.id,'completed_at',c.completed_at,'credited',r.route_type='return');
 INSERT INTO public.uniride_driver_operations_v19(key,actor,action,payload,result) VALUES(p_key,actor,'driver-complete-v20',p_payload,output);
 FOR uid IN SELECT id FROM public.profiles WHERE role='admin' LOOP PERFORM public.uniride_emit_v4(uid,'driver_completed',jsonb_build_object('audience','admin','ride_id',r.id,'route_type',r.route_type,'service_date',r.date,'bus',(SELECT name FROM public.buses WHERE id=r.bus_id),'arrived_at',c.completed_at),'driver-completed:'||r.id,now()+interval '7 days'); END LOOP;
 RETURN output;
END $$;

CREATE FUNCTION public.uniride_profile_extras_v20(p_save boolean DEFAULT false,p_payload jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); dob date; lat numeric; lng numeric; result jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='student') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF p_save THEN
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('birthday','latitude','longitude')) THEN RAISE EXCEPTION 'حقول غير مسموحة.'; END IF;
  dob:=nullif(p_payload->>'birthday','')::date;lat:=nullif(p_payload->>'latitude','')::numeric;lng:=nullif(p_payload->>'longitude','')::numeric;
  IF dob> (now() AT TIME ZONE 'Asia/Damascus')::date OR dob<DATE '1900-01-01' OR lat::text IN('NaN','Infinity','-Infinity') OR lng::text IN('NaN','Infinity','-Infinity') OR lat NOT BETWEEN -90 AND 90 OR lng NOT BETWEEN -180 AND 180 OR (lat IS NULL)<>(lng IS NULL) THEN RAISE EXCEPTION 'راجع تاريخ الميلاد وإحداثيات الموقع.'; END IF;
  INSERT INTO public.uniride_profile_extras_v20 VALUES(actor,dob,lat,lng) ON CONFLICT(user_id) DO UPDATE SET birthday=EXCLUDED.birthday,latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude;
 END IF;
 SELECT to_jsonb(x)-'user_id' INTO result FROM public.uniride_profile_extras_v20 x WHERE user_id=actor;
 RETURN coalesce(result,jsonb_build_object('birthday',null,'latitude',null,'longitude',null));
END $$;

CREATE FUNCTION public.uniride_birthdays_v20() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d date:=(now() AT TIME ZONE 'Asia/Damascus')::date; person record; uid uuid;
BEGIN
 FOR person IN SELECT p.id,p.full_name FROM public.profiles p JOIN public.uniride_profile_extras_v20 x ON x.user_id=p.id WHERE p.role='student' AND to_char(x.birthday,'MM-DD')=to_char(d,'MM-DD') LOOP
  INSERT INTO public.uniride_birthday_cards_v20(student_id,year) VALUES(person.id,extract(year FROM d)::integer) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN CONTINUE; END IF;
  PERFORM public.uniride_emit_v4(person.id,'birthday',jsonb_build_object('audience','student','student',person.full_name,'once_key',d::text),'birthday:'||d,now()+interval '1 day');
  FOR uid IN SELECT id FROM public.profiles WHERE role='admin' LOOP PERFORM public.uniride_emit_v4(uid,'birthday',jsonb_build_object('audience','admin','student',person.full_name,'once_key',person.id::text||d::text),'birthday:'||person.id::text||d,now()+interval '1 day'); END LOOP;
 END LOOP;
END $$;
CREATE FUNCTION public.uniride_birthday_card_v20() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d date:=(now() AT TIME ZONE 'Asia/Damascus')::date; card uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='student') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 PERFORM public.uniride_birthdays_v20();
 UPDATE public.uniride_birthday_cards_v20 SET shown_at=now() WHERE student_id=auth.uid() AND year=extract(year FROM d)::integer AND shown_at IS NULL AND EXISTS(SELECT 1 FROM public.uniride_profile_extras_v20 x WHERE x.user_id=auth.uid() AND to_char(x.birthday,'MM-DD')=to_char(d,'MM-DD')) RETURNING student_id INTO card;
 RETURN jsonb_build_object('show',card IS NOT NULL,'name',(SELECT full_name FROM public.profiles WHERE id=auth.uid()));
END $$;

CREATE FUNCTION public.uniride_driver_money_notice_v20() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid;
BEGIN
 SELECT driver_id INTO uid FROM public.uniride_driver_accounts_v17 WHERE bus_id=NEW.bus_id;
 IF uid IS NOT NULL THEN PERFORM public.uniride_emit_v4(uid,'driver_money',jsonb_build_object('audience','driver','kind',NEW.kind,'amount',NEW.amount,'note',NEW.note),'driver-money:'||NEW.id,now()+interval '30 days'); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER driver_money_notice_v20 AFTER INSERT ON public.uniride_driver_transactions_v17 FOR EACH ROW EXECUTE FUNCTION public.uniride_driver_money_notice_v20();

REVOKE ALL ON FUNCTION public.uniride_driver_complete_v20(jsonb,uuid),public.uniride_driver_read_v20(boolean),public.uniride_profile_extras_v20(boolean,jsonb),public.uniride_birthday_card_v20() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_driver_complete_v20(jsonb,uuid),public.uniride_driver_read_v20(boolean),public.uniride_profile_extras_v20(boolean,jsonb),public.uniride_birthday_card_v20() TO authenticated;
REVOKE ALL ON FUNCTION public.uniride_service_ride_event_v20(),public.uniride_driver_money_notice_v20(),public.uniride_birthdays_v20() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.uniride_driver_read_v19(boolean) FROM PUBLIC,anon,authenticated;
-- v19 cannot be used directly to credit old trips or go wages after this upgrade.
ALTER FUNCTION public.uniride_driver_action_v19(text,jsonb,uuid) RENAME TO uniride_driver_action_legacy_v19;
REVOKE ALL ON FUNCTION public.uniride_driver_action_legacy_v19(text,jsonb,uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.uniride_driver_action_v19(p_action text,p_payload jsonb,p_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_action='driver-trip-complete' THEN RAISE EXCEPTION 'استخدم تأكيد الرحلة في الإصدار الجديد.'; END IF;
 RETURN public.uniride_driver_action_legacy_v19(p_action,p_payload,p_key);
END $$;
REVOKE ALL ON FUNCTION public.uniride_driver_action_v19(text,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_driver_action_v19(text,jsonb,uuid) TO authenticated;
CREATE FUNCTION public.uniride_manifest_notice_v20() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rid uuid; uid uuid;
BEGIN
 IF TG_OP='DELETE' THEN rid:=OLD.ride_id; ELSE rid:=NEW.ride_id; END IF;
 SELECT a.driver_id INTO uid FROM public.rides r JOIN public.uniride_service_rides_v20 e ON e.ride_id=r.id JOIN public.uniride_driver_accounts_v17 a ON a.bus_id=r.bus_id WHERE r.id=rid;
 IF uid IS NOT NULL THEN PERFORM public.uniride_emit_v4(uid,'driver_trip',jsonb_build_object('audience','driver','ride_id',rid),'driver-trip:'||rid,now()+interval '7 days'); END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER manifest_notice_v20 AFTER INSERT OR UPDATE OR DELETE ON public.ride_students FOR EACH ROW EXECUTE FUNCTION public.uniride_manifest_notice_v20();
CREATE TRIGGER stops_notice_v20 AFTER INSERT OR UPDATE OR DELETE ON public.ride_university_stops FOR EACH ROW EXECUTE FUNCTION public.uniride_manifest_notice_v20();
REVOKE ALL ON FUNCTION public.uniride_manifest_notice_v20() FROM PUBLIC,anon,authenticated;
-- Notification function upgrades and birthday scheduling follow below.

CREATE OR REPLACE FUNCTION public.uniride_emit_v4(p_recipient uuid,p_kind text,p_context jsonb,p_scope text,p_expires timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $emit$
DECLARE nid uuid; ek text:=p_recipient::text||':'||p_scope||':'||COALESCE(p_context->>'once_key',txid_current()::text);
BEGIN
 IF p_expires<=clock_timestamp() OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_recipient AND role IN('admin','student','driver')) THEN RETURN; END IF;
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
CREATE OR REPLACE FUNCTION public.uniride_notifications_v4(p_action text,p_payload jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $api$
DECLARE actor uuid:=auth.uid(); role_name text; device uuid; sub public.uniride_push_subscriptions%ROWTYPE; page integer; unread boolean; nid uuid; output jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role IN('admin','student','driver')) THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 SELECT role INTO role_name FROM public.profiles WHERE id=actor;
 IF p_action='summary' AND role_name IN('admin','student') THEN PERFORM public.uniride_birthdays_v20(); END IF;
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
CREATE OR REPLACE FUNCTION public.uniride_push_check_v4(p_id uuid,p_token uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $check$
 SELECT EXISTS(SELECT 1 FROM public.uniride_push_deliveries d JOIN public.uniride_notifications n ON n.id=d.notification_id JOIN public.uniride_push_subscriptions s ON s.id=d.subscription_id WHERE d.id=p_id AND d.lease_token=p_token AND d.status='sending' AND d.lease_until>now() AND s.active AND s.recipient_id=n.recipient_id AND n.expires_at>now() AND n.superseded_at IS NULL
 AND (n.kind<>'wallet_debt_reminder' OR EXISTS(SELECT 1 FROM public.wallets w WHERE w.student_id=n.recipient_id AND w.balance<0 AND w.balance::text NOT IN('NaN','Infinity','-Infinity') AND w.balance=(n.context->>'balance')::numeric AND n.context->>'reminder_date'=(now() AT TIME ZONE 'Asia/Damascus')::date::text))
 AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=n.recipient_id AND p.role IN('admin','student','driver') AND (n.kind='test' OR COALESCE(n.context->>'audience','student')=p.role))
 AND (n.kind<>'driver_trip' OR EXISTS(SELECT 1 FROM public.rides dr JOIN public.uniride_service_rides_v20 de ON de.ride_id=dr.id JOIN public.uniride_driver_accounts_v17 da ON da.bus_id=dr.bus_id WHERE dr.id=(n.context->>'ride_id')::uuid AND da.driver_id=n.recipient_id))
 AND (n.kind NOT IN('ride_assigned','ride_changed','ride_reminder') OR EXISTS(SELECT 1 FROM public.ride_students rs WHERE rs.student_id=n.recipient_id AND rs.ride_id=(n.context->>'ride_id')::uuid AND public.uniride_ride_context_v4(rs.ride_id,rs.student_id)=n.context-'old_bus'-'old_departure'-'once_key'))
 AND (n.kind<>'finish_reminder' OR (NOT EXISTS(SELECT 1 FROM public.return_candidates WHERE student_id=n.recipient_id AND date=(n.context->>'service_date')::date) AND NOT EXISTS(SELECT 1 FROM public.ride_students rs JOIN public.rides r ON r.id=rs.ride_id WHERE rs.student_id=n.recipient_id AND r.date=(n.context->>'service_date')::date AND r.route_type='return'))));
$check$;
CREATE OR REPLACE FUNCTION public.uniride_push_bind_v6(p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); sub public.uniride_push_subscriptions%ROWTYPE; device uuid;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role IN('admin','student','driver')) THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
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
DROP POLICY notification_own_v4 ON public.uniride_notifications;
CREATE POLICY notification_own_v4 ON public.uniride_notifications FOR SELECT TO authenticated USING(recipient_id=auth.uid() AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role IN('admin','student','driver') AND (kind='test' OR coalesce(context->>'audience','student')=p.role)));
DO $schedule$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
  PERFORM cron.schedule('uniride-birthdays-v20','5 * * * *','SELECT public.uniride_birthdays_v20()');
 END IF;
END $schedule$;
NOTIFY pgrst,'reload schema';
COMMIT;
