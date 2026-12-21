-- Apply once after v10. Starts disabled; configure Vault before enabling wakes.
-- Does not rewrite notifications, balances, transactions or bookings.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $guard$ BEGIN
 IF to_regprocedure('public.uniride_debt_reminders_v10(timestamptz)') IS NULL THEN RAISE EXCEPTION 'Apply v10 first.'; END IF;
 IF to_regclass('public.uniride_push_workers_v11') IS NOT NULL THEN RAISE EXCEPTION 'Immediate push v11 already exists. Do not rerun.'; END IF;
END $guard$;
CREATE TABLE public.uniride_push_workers_v11 (
 slot smallint PRIMARY KEY CHECK(slot BETWEEN 1 AND 2), token uuid,
 lease_until timestamptz NOT NULL DEFAULT '-infinity'
);
INSERT INTO public.uniride_push_workers_v11(slot) VALUES(1),(2);
CREATE TABLE public.uniride_push_runtime_v11 (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), enabled boolean NOT NULL DEFAULT false,
 dispatch_url text, last_wake_at timestamptz, last_wake_error text
);
INSERT INTO public.uniride_push_runtime_v11(id) VALUES(true);
ALTER TABLE public.uniride_push_workers_v11 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_push_runtime_v11 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_push_workers_v11,public.uniride_push_runtime_v11 FROM PUBLIC,anon,authenticated,service_role;
-- pg_net briefly stores request headers. End-user roles must not read them.
DO $guard$ BEGIN
 IF to_regclass('net.http_request_queue') IS NOT NULL THEN EXECUTE 'REVOKE SELECT ON net.http_request_queue FROM PUBLIC,anon,authenticated'; END IF;
END $guard$;

CREATE FUNCTION public.uniride_push_wake_v11() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog SET lock_timeout='250ms' AS $wake$
DECLARE cfg public.uniride_push_runtime_v11%ROWTYPE; secret text; free_slots integer; n integer;
BEGIN
 IF NOT pg_try_advisory_xact_lock(19711219,11) THEN RETURN 0; END IF;
 SELECT * INTO cfg FROM public.uniride_push_runtime_v11 WHERE id;
 IF NOT cfg.enabled THEN RETURN 0; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.uniride_push_deliveries WHERE attempts<6 AND ((status='pending' AND available_at<=clock_timestamp()) OR (status='sending' AND lease_until<=clock_timestamp()))) THEN RETURN 0; END IF;
 SELECT count(*) INTO free_slots FROM public.uniride_push_workers_v11 WHERE lease_until<=clock_timestamp();
 IF free_slots=0 THEN RETURN 0; END IF;
 IF cfg.dispatch_url IS NULL OR cfg.dispatch_url !~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/push-dispatch$' THEN
  UPDATE public.uniride_push_runtime_v11 SET last_wake_error='missing_config' WHERE id; RETURN 0;
 END IF;
 SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE name='uniride_push_dispatch_secret';
 IF secret IS NULL OR length(secret) NOT BETWEEN 32 AND 512 OR secret ~ '[[:cntrl:]]' THEN
  UPDATE public.uniride_push_runtime_v11 SET last_wake_error='missing_config' WHERE id; RETURN 0;
 END IF;
 FOR n IN 1..free_slots LOOP
  PERFORM net.http_post(url:=cfg.dispatch_url,headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',secret),body:='{"source":"outbox-v11"}'::jsonb,timeout_milliseconds:=5000);
 END LOOP;
 UPDATE public.uniride_push_runtime_v11 SET last_wake_at=clock_timestamp(),last_wake_error=NULL WHERE id;
 RETURN free_slots;
EXCEPTION WHEN OTHERS THEN
 -- Do not log request headers, decrypted secrets or raw exception messages.
 BEGIN UPDATE public.uniride_push_runtime_v11 SET last_wake_error='enqueue_failed' WHERE id; EXCEPTION WHEN OTHERS THEN NULL; END;
 RETURN 0;
END; $wake$;

CREATE FUNCTION public.uniride_push_outbox_wake_v11() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $trigger$
BEGIN
 IF NEW.status<>'pending' OR NEW.available_at>clock_timestamp() THEN RETURN NULL; END IF;
 IF current_setting('uniride.push_wake_v11',true)='1' THEN RETURN NULL; END IF;
 PERFORM set_config('uniride.push_wake_v11','1',true);
 PERFORM public.uniride_push_wake_v11();
 RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL; -- Notification delivery cannot reject a booking/payment.
END; $trigger$;
CREATE CONSTRAINT TRIGGER push_outbox_wake_v11 AFTER INSERT OR UPDATE ON public.uniride_push_deliveries
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN(NEW.status='pending') EXECUTE FUNCTION public.uniride_push_outbox_wake_v11();

CREATE FUNCTION public.uniride_push_worker_acquire_v11() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE output jsonb;
BEGIN
 WITH free AS (SELECT slot FROM public.uniride_push_workers_v11 WHERE lease_until<=clock_timestamp() ORDER BY slot FOR UPDATE SKIP LOCKED LIMIT 1),
 leased AS (UPDATE public.uniride_push_workers_v11 w SET token=gen_random_uuid(),lease_until=clock_timestamp()+interval '150 seconds' FROM free f WHERE w.slot=f.slot RETURNING w.slot,w.token)
 SELECT jsonb_build_object('slot',slot,'token',token) INTO output FROM leased;
 RETURN output;
END $$;

CREATE FUNCTION public.uniride_push_worker_release_v11(p_slot integer,p_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE public.uniride_push_workers_v11 SET token=NULL,lease_until='-infinity' WHERE slot=p_slot AND token=p_token;
 IF NOT FOUND THEN RETURN jsonb_build_object('released',false); END IF;
 PERFORM public.uniride_push_wake_v11();
 RETURN jsonb_build_object('released',true);
END $$;

CREATE FUNCTION public.uniride_push_check_batch_v11(p_jobs jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE output jsonb;
BEGIN
 IF jsonb_typeof(p_jobs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_jobs) NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Invalid check batch'; END IF;
 SELECT jsonb_agg(jsonb_build_object('id',j->>'id','valid',public.uniride_push_check_v4((j->>'id')::uuid,(j->>'token')::uuid))) INTO output FROM jsonb_array_elements(p_jobs) j;
 RETURN output;
END $$;

CREATE FUNCTION public.uniride_push_finish_batch_v11(p_results jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item jsonb; current_job public.uniride_push_deliveries%ROWTYPE; acknowledged integer:=0;
BEGIN
 IF jsonb_typeof(p_results) IS DISTINCT FROM 'array' OR jsonb_array_length(p_results) NOT BETWEEN 1 AND 10 THEN RAISE EXCEPTION 'Invalid result batch'; END IF;
 -- Lock all delivery rows before subscriptions, in deterministic order.
 PERFORM 1 FROM public.uniride_push_deliveries WHERE id IN(SELECT (value->>'id')::uuid FROM jsonb_array_elements(p_results)) ORDER BY id FOR UPDATE;
 PERFORM 1 FROM public.uniride_push_subscriptions WHERE id IN(SELECT subscription_id FROM public.uniride_push_deliveries WHERE id IN(SELECT (value->>'id')::uuid FROM jsonb_array_elements(p_results))) ORDER BY id FOR UPDATE;
 FOR item IN SELECT value FROM jsonb_array_elements(p_results) ORDER BY value->>'id' LOOP
  IF (item->>'code')::integer NOT BETWEEN 0 AND 599 OR item->>'code' IS NULL THEN RAISE EXCEPTION 'Invalid provider code'; END IF;
  SELECT * INTO current_job FROM public.uniride_push_deliveries WHERE id=(item->>'id')::uuid AND lease_token=(item->>'token')::uuid AND status='sending';
  IF NOT FOUND THEN CONTINUE; END IF;
  -- Expired ownership is recoverable. Never cancel an unsent job just because
  -- the worker ran out of lease time. Reclaimed jobs reject the older token.
  IF (item->>'code')::integer=499 AND current_job.lease_until<=clock_timestamp() THEN CONTINUE; END IF;
  PERFORM public.uniride_push_finish_v4(current_job.id,current_job.lease_token,(item->>'code')::integer);
  acknowledged:=acknowledged+1;
 END LOOP;
 RETURN jsonb_build_object('processed',jsonb_array_length(p_results),'acknowledged',acknowledged);
END $$;

CREATE FUNCTION public.uniride_push_claim_v11(p_prepare boolean DEFAULT false,p_limit integer DEFAULT 20) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $claim$
DECLARE output jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid claim size'; END IF;
 IF p_prepare THEN PERFORM public.uniride_reminders_v4(); END IF;
 UPDATE public.uniride_push_deliveries SET status='failed',lease_token=NULL,lease_until=NULL WHERE status='sending' AND lease_until<now() AND attempts>=6;
 UPDATE public.uniride_push_deliveries d SET status='cancelled',lease_token=NULL FROM public.uniride_notifications n,public.uniride_push_subscriptions s
 WHERE d.notification_id=n.id AND d.subscription_id=s.id AND d.status IN('pending','sending') AND (n.expires_at<=now() OR n.superseded_at IS NOT NULL OR NOT s.active OR n.recipient_id<>s.recipient_id);
 WITH picked AS (SELECT d.id FROM public.uniride_push_deliveries d JOIN public.uniride_notifications n ON n.id=d.notification_id WHERE (d.status='pending' AND d.available_at<=now() OR d.status='sending' AND d.lease_until<now()) AND d.attempts<6 ORDER BY CASE WHEN n.kind IN('ride_reminder','ride_assigned','ride_changed','ride_removed','return_ready') THEN 0 WHEN n.kind='wallet_debt_reminder' THEN 2 ELSE 1 END,d.available_at,d.id FOR UPDATE OF d SKIP LOCKED LIMIT p_limit),
 claimed AS (UPDATE public.uniride_push_deliveries d SET status='sending',lease_until=now()+interval '2 minutes',lease_token=gen_random_uuid(),attempts=attempts+1 FROM picked p WHERE d.id=p.id RETURNING d.*)
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',d.id,'lease_token',d.lease_token,'attempts',d.attempts,'notification',to_jsonb(n),'subscription',jsonb_build_object('endpoint',s.endpoint,'keys',s.keys),'detailed',s.detailed) ORDER BY CASE WHEN n.kind IN('ride_reminder','ride_assigned','ride_changed','ride_removed','return_ready') THEN 0 WHEN n.kind='wallet_debt_reminder' THEN 2 ELSE 1 END,d.available_at,d.id),'[]') INTO output
 FROM claimed d JOIN public.uniride_notifications n ON n.id=d.notification_id JOIN public.uniride_push_subscriptions s ON s.id=d.subscription_id;
 RETURN output;
END; $claim$;

CREATE FUNCTION public.uniride_push_health_v11() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE counts jsonb; cfg public.uniride_push_runtime_v11%ROWTYPE; has_secret boolean:=false;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 SELECT * INTO cfg FROM public.uniride_push_runtime_v11 WHERE id;
 IF to_regclass('vault.secrets') IS NOT NULL THEN SELECT EXISTS(SELECT 1 FROM vault.secrets WHERE name='uniride_push_dispatch_secret') INTO has_secret; END IF;
 SELECT jsonb_build_object('pending',count(*) FILTER(WHERE d.status='pending'),'ready',count(*) FILTER(WHERE d.status='pending' AND d.available_at<=now()),'sending',count(*) FILTER(WHERE d.status='sending'),'failed',count(*) FILTER(WHERE d.status='failed'),'oldest_pending_seconds',COALESCE(greatest(0,extract(epoch FROM now()-(min(n.created_at) FILTER(WHERE d.status='pending')))),0)) INTO counts FROM public.uniride_push_deliveries d JOIN public.uniride_notifications n ON n.id=d.notification_id;
 RETURN counts||jsonb_build_object('active_workers',(SELECT count(*) FROM public.uniride_push_workers_v11 WHERE lease_until>clock_timestamp()),'wake_enabled',cfg.enabled,'wake_configured',has_secret AND COALESCE(cfg.dispatch_url ~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/push-dispatch$',false),'last_wake_at',cfg.last_wake_at,'last_wake_error',cfg.last_wake_error);
END $$;

REVOKE ALL ON FUNCTION public.uniride_push_wake_v11(),public.uniride_push_outbox_wake_v11(),public.uniride_push_worker_acquire_v11(),public.uniride_push_worker_release_v11(integer,uuid),public.uniride_push_claim_v11(boolean,integer),public.uniride_push_check_batch_v11(jsonb),public.uniride_push_finish_batch_v11(jsonb),public.uniride_push_health_v11() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_push_worker_acquire_v11(),public.uniride_push_worker_release_v11(integer,uuid),public.uniride_push_claim_v11(boolean,integer),public.uniride_push_check_batch_v11(jsonb),public.uniride_push_finish_batch_v11(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.uniride_push_health_v11() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
