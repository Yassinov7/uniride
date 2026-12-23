-- Apply after v17/v18. Preserve installed migrations and all business rows.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.uniride_driver_accounts_v17 ADD COLUMN linked_on date NOT NULL DEFAULT (statement_timestamp() AT TIME ZONE 'Asia/Damascus')::date;
-- Existing links retain their existing trip eligibility.
UPDATE public.uniride_driver_accounts_v17 SET linked_on='-infinity';
CREATE TABLE public.uniride_driver_operations_v19 (
 key uuid PRIMARY KEY, actor uuid NOT NULL REFERENCES public.profiles(id),
 action text NOT NULL, payload jsonb NOT NULL, result jsonb NOT NULL
);
ALTER TABLE public.uniride_driver_operations_v19 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_driver_operations_v19 FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.uniride_driver_read_v19(p_admin boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); a public.uniride_driver_accounts_v17%ROWTYPE; account jsonb; trips jsonb; txs jsonb; accounts jsonb; balance numeric; earned numeric;
BEGIN
 IF p_admin THEN
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('driver_id',acct.driver_id,'bus_id',acct.bus_id,'trip_wage',acct.trip_wage,
   'buses',jsonb_build_object('id',b.id,'name',b.name,'driver_name',b.driver_name),
   'balance',(SELECT coalesce(sum(t.amount),0) FROM public.uniride_driver_transactions_v17 t WHERE t.bus_id=acct.bus_id)) ORDER BY b.name,acct.bus_id),'[]') INTO accounts
   FROM public.uniride_driver_accounts_v17 acct JOIN public.buses b ON b.id=acct.bus_id;
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC,t.id),'[]') INTO txs FROM public.uniride_driver_transactions_v17 t;
  RETURN jsonb_build_object('accounts',accounts,'transactions',txs);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='driver') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 SELECT * INTO a FROM public.uniride_driver_accounts_v17 WHERE driver_id=actor;
 IF NOT FOUND THEN RETURN jsonb_build_object('account',null,'rides','[]'::jsonb,'transactions','[]'::jsonb,'balance',0,'earned_total',0); END IF;
 SELECT jsonb_build_object('bus_id',a.bus_id,'trip_wage',a.trip_wage,'buses',jsonb_build_object('id',b.id,'name',b.name,'driver_name',b.driver_name)) INTO account FROM public.buses b WHERE b.id=a.bus_id;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'date',r.date,'time',r.time,'route_type',r.route_type,
 'completed',EXISTS(SELECT 1 FROM public.uniride_driver_transactions_v17 t WHERE t.ride_id=r.id AND t.kind='trip_wage'),
 'can_complete',r.date+r.time <= (statement_timestamp() AT TIME ZONE 'Asia/Damascus')) ORDER BY r.date DESC,r.time,r.id),'[]') INTO trips
 FROM public.rides r WHERE r.bus_id=a.bus_id AND r.date>=a.linked_on AND r.route_type IN('go','return');
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC,t.id),'[]'),coalesce(sum(t.amount),0),coalesce(sum(t.amount) FILTER(WHERE t.kind='trip_wage'),0)
 INTO txs,balance,earned FROM public.uniride_driver_transactions_v17 t WHERE t.bus_id=a.bus_id;
 RETURN jsonb_build_object('account',account,'rides',trips,'transactions',txs,'balance',balance,'earned_total',earned);
END $$;

CREATE FUNCTION public.uniride_driver_action_v19(p_action text,p_payload jsonb,p_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); role_name text; previous public.uniride_driver_operations_v19%ROWTYPE;
 a public.uniride_driver_accounts_v17%ROWTYPE; r public.rides%ROWTYPE; bid uuid; target uuid; amount numeric; tx uuid; result jsonb; expected jsonb; actual jsonb;
BEGIN
 SELECT role INTO role_name FROM public.profiles WHERE id=actor;
 IF actor IS NULL OR role_name IS NULL OR p_action IS NULL OR p_action NOT IN('driver-link','driver-wage-set','driver-fine','driver-payout','driver-trip-complete')
 OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' OR p_key IS NULL THEN RAISE EXCEPTION 'طلب غير صالح.'; END IF;
 IF (p_action='driver-trip-complete' AND role_name<>'driver') OR (p_action<>'driver-trip-complete' AND role_name<>'admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 -- One lock order across all driver writes, including bulk payouts and retries.
 PERFORM pg_advisory_xact_lock(19711219,19);
 SELECT * INTO previous FROM public.uniride_driver_operations_v19 WHERE key=p_key;
 IF FOUND THEN
  IF previous.actor<>actor OR previous.action<>p_action OR previous.payload<>p_payload THEN RAISE EXCEPTION 'مفتاح العملية مستخدم لطلب مختلف.'; END IF;
  RETURN previous.result;
 END IF;
 IF p_action='driver-link' THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('driver_id','bus_id')) THEN RAISE EXCEPTION 'حقول غير مسموحة.'; END IF;
  target:=(p_payload->>'driver_id')::uuid; bid:=(p_payload->>'bus_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=target AND role='driver') OR NOT EXISTS(SELECT 1 FROM public.buses WHERE id=bid) THEN RAISE EXCEPTION 'اختر حساب سائق وباصًا صالحين.'; END IF;
  SELECT * INTO a FROM public.uniride_driver_accounts_v17 WHERE driver_id=target;
  IF FOUND AND a.bus_id<>bid THEN RAISE EXCEPTION 'هذا الحساب مرتبط بباص بالفعل.'; END IF;
  IF EXISTS(SELECT 1 FROM public.uniride_driver_accounts_v17 WHERE bus_id=bid AND driver_id<>target) THEN RAISE EXCEPTION 'الباص مرتبط بحساب سائق آخر.'; END IF;
  IF a.driver_id IS NULL AND EXISTS(SELECT 1 FROM public.uniride_driver_transactions_v17 WHERE bus_id=bid) THEN RAISE EXCEPTION 'هذا الباص له سجل مالي سابق. راجع الإدارة قبل تغيير مالك المحفظة.'; END IF;
  INSERT INTO public.uniride_driver_accounts_v17(driver_id,bus_id,updated_by) VALUES(target,bid,actor) ON CONFLICT(driver_id) DO NOTHING;
  result:=jsonb_build_object('driver_id',target,'bus_id',bid);
 ELSIF p_action='driver-trip-complete' THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('ride_id','expected_wage')) THEN RAISE EXCEPTION 'حقول غير مسموحة.'; END IF;
  SELECT * INTO a FROM public.uniride_driver_accounts_v17 WHERE driver_id=actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'حسابك غير مرتبط بباص.'; END IF;
  SELECT * INTO r FROM public.rides WHERE id=(p_payload->>'ride_id')::uuid FOR UPDATE;
  IF NOT FOUND OR r.bus_id<>a.bus_id OR r.date<a.linked_on OR r.route_type NOT IN('go','return') THEN RAISE EXCEPTION 'الرحلة غير مسندة إليك.'; END IF;
  SELECT id INTO tx FROM public.uniride_driver_transactions_v17 WHERE ride_id=r.id AND kind='trip_wage';
  IF tx IS NULL THEN
   IF r.date+r.time > (statement_timestamp() AT TIME ZONE 'Asia/Damascus') THEN RAISE EXCEPTION 'لا يمكنك إكمال الرحلة قبل موعدها.'; END IF;
   IF a.trip_wage<=0 OR (p_payload->>'expected_wage')::numeric IS DISTINCT FROM a.trip_wage THEN RAISE EXCEPTION 'تغيرت أجرة الرحلة أو لم تُحدد. حدّث الصفحة ثم أكد مجددًا.'; END IF;
   INSERT INTO public.uniride_driver_transactions_v17(bus_id,kind,amount,ride_id,note,created_by)
   VALUES(a.bus_id,'trip_wage',a.trip_wage,r.id,'أجرة رحلة '||CASE WHEN r.route_type='go' THEN 'ذهاب' ELSE 'عودة' END||' بتاريخ '||r.date,actor) RETURNING id INTO tx;
  END IF;
  result:=jsonb_build_object('transaction_id',tx);
 ELSIF p_action IN('driver-wage-set','driver-fine') THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('bus_id','amount','note')) THEN RAISE EXCEPTION 'حقول غير مسموحة.'; END IF;
  bid:=(p_payload->>'bus_id')::uuid; amount:=(p_payload->>'amount')::numeric;
  IF amount IS NULL OR amount::text IN('NaN','Infinity','-Infinity') OR amount<0 OR amount>100000000 OR amount<>round(amount,2) THEN RAISE EXCEPTION 'المبلغ غير صالح.'; END IF;
  PERFORM 1 FROM public.uniride_driver_accounts_v17 WHERE bus_id=bid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'لا يوجد سائق مرتبط بالباص.'; END IF;
  IF p_action='driver-wage-set' THEN
   UPDATE public.uniride_driver_accounts_v17 SET trip_wage=amount,updated_at=now(),updated_by=actor WHERE bus_id=bid;
   result:=jsonb_build_object('bus_id',bid,'amount',amount);
  ELSE
   IF amount<=0 OR p_payload->>'note' IS NULL OR length(btrim(p_payload->>'note')) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'أدخل مبلغ المخالفة وسببها.'; END IF;
   INSERT INTO public.uniride_driver_transactions_v17(bus_id,kind,amount,note,created_by) VALUES(bid,'fine',-amount,btrim(p_payload->>'note'),actor) RETURNING id INTO tx;
   result:=jsonb_build_object('transaction_id',tx);
  END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('bus_id','note','expected')) OR p_payload->>'note' IS NULL OR length(btrim(p_payload->>'note')) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'أدخل ملاحظة الصرف.'; END IF;
  bid:=(p_payload->>'bus_id')::uuid;
  expected:=p_payload->'expected';
  SELECT coalesce(jsonb_agg(jsonb_build_object('bus_id',v.bus_id,'balance',v.balance) ORDER BY v.bus_id),'[]') INTO actual FROM (
   SELECT acct.bus_id,sum(t.amount) balance FROM public.uniride_driver_accounts_v17 acct JOIN public.uniride_driver_transactions_v17 t ON t.bus_id=acct.bus_id
   WHERE bid IS NULL OR acct.bus_id=bid GROUP BY acct.bus_id HAVING sum(t.amount)>0
  ) v;
  IF expected IS NULL OR expected IS DISTINCT FROM actual THEN RAISE EXCEPTION 'تغيرت الأرصدة المستحقة. حدّث الصفحة وراجع الصرف مجددًا.'; END IF;
  result:=public.uniride_driver_pay_v17(bid,p_payload->>'note');
 END IF;
 INSERT INTO public.uniride_driver_operations_v19(key,actor,action,payload,result) VALUES(p_key,actor,p_action,p_payload,result);
 RETURN result;
END $$;
-- Disable old entry points that bypass retry, confirmation and ownership checks.
REVOKE ALL ON FUNCTION public.uniride_driver_link_v17(uuid,uuid),public.uniride_driver_link_v18(uuid,uuid),public.uniride_driver_wage_set_v17(uuid,numeric),public.uniride_driver_trip_complete_v17(uuid),public.uniride_driver_fine_v17(uuid,numeric,text),public.uniride_driver_pay_v17(uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.uniride_driver_read_v19(boolean),public.uniride_driver_action_v19(text,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_driver_read_v19(boolean),public.uniride_driver_action_v19(text,jsonb,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
