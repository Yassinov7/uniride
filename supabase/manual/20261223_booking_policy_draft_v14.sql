-- Phase 2 foundation only. DOES NOT activate or modify any charging/refund flow.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.uniride_booking_policy_valid_v14(p jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$ SELECT coalesce(
 jsonb_typeof(p)='object' AND (SELECT count(*) FROM jsonb_object_keys(CASE WHEN jsonb_typeof(p)='object' THEN p ELSE '{}'::jsonb END))=8
 AND p ?& ARRAY['charge_event','link_directions','return_charge_event','recurrence_weeks','allow_cancellation','refund_before_cutoff','fare_basis','go_share_percent']
 AND p->>'charge_event' IN('request_submit','request_approval','ride_assignment') AND p->>'return_charge_event' IN('request_submit','request_approval','ride_assignment')
 AND jsonb_typeof(p->'link_directions')='boolean' AND jsonb_typeof(p->'allow_cancellation')='boolean' AND jsonb_typeof(p->'refund_before_cutoff')='boolean'
 AND p->>'fare_basis'='daily_total'
 AND (p->'go_share_percent'='null'::jsonb OR (jsonb_typeof(p->'go_share_percent')='number' AND p->>'go_share_percent' ~ '^(100|[1-9]?[0-9])$'))
 AND p->'recurrence_weeks' IN('1'::jsonb,'2'::jsonb,'3'::jsonb,'4'::jsonb)
 AND (p->'link_directions'='false'::jsonb OR p->>'charge_event'=p->>'return_charge_event'),false) $$;
CREATE TABLE IF NOT EXISTS public.uniride_booking_policy_draft (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), policy jsonb NOT NULL CHECK(public.uniride_booking_policy_valid_v14(policy)), version integer NOT NULL DEFAULT 1 CHECK(version>0), updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid REFERENCES public.profiles(id)
);
INSERT INTO public.uniride_booking_policy_draft(id,policy) VALUES(true,'{"charge_event":"request_approval","link_directions":true,"return_charge_event":"request_approval","recurrence_weeks":4,"allow_cancellation":true,"refund_before_cutoff":true,"fare_basis":"daily_total","go_share_percent":null}') ON CONFLICT DO NOTHING;
-- Upgrade only draft metadata if this draft-only file was previously installed.
UPDATE public.uniride_booking_policy_draft SET policy=jsonb_build_object('fare_basis','daily_total','go_share_percent',NULL)||policy,version=version+1,updated_at=clock_timestamp() WHERE NOT(policy ?& ARRAY['fare_basis','go_share_percent']);
ALTER TABLE public.uniride_booking_policy_draft ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_booking_policy_draft FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.uniride_booking_policy_draft_v14(p_policy jsonb DEFAULT NULL,p_version integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); item public.uniride_booking_policy_draft%ROWTYPE;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 SELECT * INTO STRICT item FROM public.uniride_booking_policy_draft WHERE id FOR UPDATE;
 IF p_policy IS NOT NULL THEN
  IF NOT public.uniride_booking_policy_valid_v14(p_policy) OR p_version IS NULL OR p_version<1 THEN RAISE EXCEPTION 'إعدادات الحجز غير صالحة.'; END IF;
  IF item.version=p_version THEN
   UPDATE public.uniride_booking_policy_draft SET policy=p_policy,version=version+1,updated_at=clock_timestamp(),updated_by=actor WHERE id RETURNING * INTO item;
  ELSIF NOT(item.version=p_version+1 AND item.policy=p_policy) THEN RAISE EXCEPTION 'تغيرت المسودة من نافذة أخرى. أعد تحميل الإعدادات.';
  END IF;
 END IF;
 RETURN jsonb_build_object('policy',item.policy,'version',item.version,'updated_at',item.updated_at,'status','draft','active',false);
END $$;
REVOKE ALL ON FUNCTION public.uniride_booking_policy_valid_v14(jsonb),public.uniride_booking_policy_draft_v14(jsonb,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_booking_policy_draft_v14(jsonb,integer) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
