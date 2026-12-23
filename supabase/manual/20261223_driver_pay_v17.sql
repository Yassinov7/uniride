-- Driver accounts, trip wages and auditable wallet ledger. Existing buses and rides stay intact.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE TABLE public.uniride_driver_accounts_v17 (
 driver_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 bus_id uuid NOT NULL UNIQUE REFERENCES public.buses(id) ON DELETE RESTRICT,
 trip_wage numeric(12,2) NOT NULL DEFAULT 0 CHECK (trip_wage >= 0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid REFERENCES public.profiles(id)
);
CREATE TABLE public.uniride_driver_transactions_v17 (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 bus_id uuid NOT NULL REFERENCES public.buses(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK (kind IN ('trip_wage','fine','payout')),
 amount numeric(12,2) NOT NULL CHECK (amount <> 0),
 ride_id uuid REFERENCES public.rides(id) ON DELETE RESTRICT,
 note text NOT NULL CHECK (length(btrim(note)) BETWEEN 1 AND 500),
 created_by uuid NOT NULL REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((kind='trip_wage' AND amount>0 AND ride_id IS NOT NULL) OR
        (kind='fine' AND amount<0 AND ride_id IS NULL) OR
        (kind='payout' AND amount<0 AND ride_id IS NULL))
);
CREATE UNIQUE INDEX uniride_driver_trip_wage_once_v17 ON public.uniride_driver_transactions_v17(ride_id) WHERE kind='trip_wage';
CREATE INDEX uniride_driver_transactions_bus_time_v17 ON public.uniride_driver_transactions_v17(bus_id,created_at DESC,id DESC);
ALTER TABLE public.uniride_driver_accounts_v17 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uniride_driver_transactions_v17 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_driver_accounts_v17,public.uniride_driver_transactions_v17 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.uniride_driver_accounts_v17,public.uniride_driver_transactions_v17 TO authenticated;
CREATE POLICY driver_accounts_read_v17 ON public.uniride_driver_accounts_v17 FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND (p.role='admin' OR (p.role='driver' AND p.id=driver_id)))
);
CREATE POLICY driver_transactions_read_v17 ON public.uniride_driver_transactions_v17 FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='admin') OR
 EXISTS(SELECT 1 FROM public.uniride_driver_accounts_v17 a WHERE a.driver_id=auth.uid() AND a.bus_id=uniride_driver_transactions_v17.bus_id)
);

CREATE FUNCTION public.uniride_driver_link_v17(p_driver uuid,p_bus uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_driver AND role IN('student','driver')) OR NOT EXISTS(SELECT 1 FROM public.buses WHERE id=p_bus) THEN RAISE EXCEPTION 'حساب سائق صالح أو باص غير موجود.'; END IF;
 IF EXISTS(SELECT 1 FROM public.uniride_driver_accounts_v17 a WHERE a.driver_id=p_driver AND a.bus_id<>p_bus AND EXISTS(SELECT 1 FROM public.uniride_driver_transactions_v17 t WHERE t.bus_id=a.bus_id)) THEN RAISE EXCEPTION 'لا يمكن تغيير باص سائق لديه حركات مالية.'; END IF;
 INSERT INTO public.uniride_driver_accounts_v17(driver_id,bus_id,updated_by) VALUES(p_driver,p_bus,auth.uid())
 ON CONFLICT(driver_id) DO UPDATE SET bus_id=EXCLUDED.bus_id,updated_at=now(),updated_by=auth.uid();
 UPDATE public.profiles SET role='driver' WHERE id=p_driver;
END $$;

CREATE FUNCTION public.uniride_driver_wage_set_v17(p_bus uuid,p_amount numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF p_amount IS NULL OR p_amount<0 OR p_amount>100000000 OR p_amount<>round(p_amount,2) THEN RAISE EXCEPTION 'قيمة الأجرة غير صالحة.'; END IF;
 UPDATE public.uniride_driver_accounts_v17 SET trip_wage=p_amount,updated_at=now(),updated_by=auth.uid() WHERE bus_id=p_bus;
 IF NOT FOUND THEN RAISE EXCEPTION 'لا يوجد سائق مرتبط بهذا الباص.'; END IF;
END $$;

CREATE FUNCTION public.uniride_driver_trip_complete_v17(p_ride uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); a public.uniride_driver_accounts_v17%ROWTYPE; r public.rides%ROWTYPE; amount numeric(12,2); tx uuid; was_completed boolean:=false;
BEGIN
 SELECT * INTO a FROM public.uniride_driver_accounts_v17 WHERE driver_id=actor FOR UPDATE;
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='driver') OR NOT FOUND THEN RAISE EXCEPTION 'حساب السائق غير مرتبط بباص.'; END IF;
 SELECT * INTO r FROM public.rides WHERE id=p_ride AND bus_id=a.bus_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'الرحلة غير موجودة أو غير مسندة إلى باصك.'; END IF;
 SELECT id INTO tx FROM public.uniride_driver_transactions_v17 WHERE ride_id=p_ride AND kind='trip_wage';
 IF FOUND THEN RETURN jsonb_build_object('transaction_id',tx,'already_completed',true); END IF;
 SELECT trip_wage INTO amount FROM public.uniride_driver_accounts_v17 WHERE driver_id=actor;
 IF amount<=0 THEN RAISE EXCEPTION 'لم يحدد المشرف أجرة الرحلة بعد.'; END IF;
 INSERT INTO public.uniride_driver_transactions_v17(bus_id,kind,amount,ride_id,note,created_by)
 VALUES(a.bus_id,'trip_wage',amount,p_ride,'أجرة رحلة '||r.route_type||' بتاريخ '||r.date::text,actor)
 ON CONFLICT DO NOTHING RETURNING id INTO tx;
 IF tx IS NULL THEN SELECT id INTO tx FROM public.uniride_driver_transactions_v17 WHERE ride_id=p_ride AND kind='trip_wage'; was_completed:=true; END IF;
 RETURN jsonb_build_object('transaction_id',tx,'already_completed',was_completed);
END $$;

CREATE FUNCTION public.uniride_driver_fine_v17(p_bus uuid,p_amount numeric,p_note text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tx uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.uniride_driver_accounts_v17 WHERE bus_id=p_bus) OR p_amount IS NULL OR p_amount<=0 OR p_amount>100000000 OR p_amount<>round(p_amount,2) OR length(btrim(p_note)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'بيانات المخالفة غير صالحة.'; END IF;
 INSERT INTO public.uniride_driver_transactions_v17(bus_id,kind,amount,note,created_by) VALUES(p_bus,'fine',-p_amount,btrim(p_note),auth.uid()) RETURNING id INTO tx;
 RETURN tx;
END $$;

CREATE FUNCTION public.uniride_driver_pay_v17(p_bus uuid,p_note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a record; payable numeric(12,2); total numeric(12,2):=0; paid integer:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF length(btrim(p_note)) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'أضف ملاحظة للتأكيد.'; END IF;
 FOR a IN SELECT bus_id FROM public.uniride_driver_accounts_v17 WHERE p_bus IS NULL OR bus_id=p_bus ORDER BY bus_id FOR UPDATE LOOP
  SELECT coalesce(sum(amount),0) INTO payable FROM public.uniride_driver_transactions_v17 WHERE bus_id=a.bus_id;
  IF payable>0 THEN
   INSERT INTO public.uniride_driver_transactions_v17(bus_id,kind,amount,note,created_by) VALUES(a.bus_id,'payout',-payable,btrim(p_note),auth.uid());
   total:=total+payable; paid:=paid+1;
  END IF;
 END LOOP;
 RETURN jsonb_build_object('drivers_paid',paid,'amount',total);
END $$;

REVOKE ALL ON FUNCTION public.uniride_driver_link_v17(uuid,uuid),public.uniride_driver_wage_set_v17(uuid,numeric),public.uniride_driver_trip_complete_v17(uuid),public.uniride_driver_fine_v17(uuid,numeric,text),public.uniride_driver_pay_v17(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_driver_link_v17(uuid,uuid),public.uniride_driver_wage_set_v17(uuid,numeric),public.uniride_driver_trip_complete_v17(uuid),public.uniride_driver_fine_v17(uuid,numeric,text),public.uniride_driver_pay_v17(uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
