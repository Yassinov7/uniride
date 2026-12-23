-- Apply once after v20. Existing notices and installed migrations stay intact.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF to_regclass('public.uniride_service_rides_v20') IS NULL THEN RAISE EXCEPTION 'Apply v20 first.'; END IF;
END $$;
CREATE FUNCTION public.uniride_announcement_v21(p_payload jsonb,p_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); ledger public.uniride_operation_keys_v1%ROWTYPE; target text; recipient record; output jsonb; recipients integer:=0;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'إرسال التنويهات متاح للمشرف فقط.'; END IF;
 IF p_key IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('title','body','audience')) THEN RAISE EXCEPTION 'بيانات التنويه غير صالحة.'; END IF;
 -- An older open admin page without an audience retains its student-only scope.
 target:=coalesce(p_payload->>'audience','students');
 IF target NOT IN('all','students','drivers') OR jsonb_typeof(p_payload->'title') IS DISTINCT FROM 'string' OR jsonb_typeof(p_payload->'body') IS DISTINCT FROM 'string' OR length(btrim(p_payload->>'title')) NOT BETWEEN 1 AND 100 OR length(btrim(p_payload->>'body')) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'راجع الجمهور وعنوان التنويه ونصه.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ops-v6:'||actor::text,0));
 SELECT * INTO ledger FROM public.uniride_operation_keys_v1 WHERE operation_key=p_key;
 IF FOUND THEN
  IF ledger.actor_id<>actor OR ledger.action<>'announcement' OR ledger.payload<>p_payload THEN RAISE EXCEPTION 'مفتاح العملية مستخدم لطلب مختلف.'; END IF;
  RETURN ledger.result;
 END IF;
 IF EXISTS(SELECT 1 FROM public.uniride_operation_keys_v1 WHERE actor_id=actor AND action='announcement' AND created_at>now()-interval '1 minute') THEN RAISE EXCEPTION 'انتظر دقيقة بين إرسال التنويهات.'; END IF;
 INSERT INTO public.uniride_operation_keys_v1(operation_key,actor_id,action,payload) VALUES(p_key,actor,'announcement',p_payload);
 FOR recipient IN SELECT id,role FROM public.profiles WHERE (target='all' AND role IN('admin','student','driver')) OR (target='students' AND role='student') OR (target='drivers' AND role='driver') LOOP
  PERFORM public.uniride_emit_v4(recipient.id,'announcement',jsonb_build_object('title',btrim(p_payload->>'title'),'body',btrim(p_payload->>'body'),'audience',recipient.role,'broadcast_audience',target,'once_key',p_key::text),'announcement:'||p_key::text,now()+interval '2 days');
  recipients:=recipients+1;
 END LOOP;
 output:=jsonb_build_object('saved',true,'audience',target,'recipients',recipients);
 UPDATE public.uniride_operation_keys_v1 SET result=output WHERE operation_key=p_key;
 RETURN output;
END $$;
REVOKE ALL ON FUNCTION public.uniride_announcement_v21(jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_announcement_v21(jsonb,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
