-- Admin-only discovery and linking for manually-created driver Auth accounts.
-- v17 tables and wallet functions remain unchanged.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE FUNCTION public.uniride_driver_admin_list_v18() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE driver_rows jsonb; bus_rows jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'id',p.id,'full_name',p.full_name,'email',u.email,
   'bus_id',a.bus_id,'trip_wage',a.trip_wage,'bus_name',b.name
 ) ORDER BY p.full_name,u.email), '[]'::jsonb)
 INTO driver_rows
 FROM public.profiles p
 JOIN auth.users u ON u.id=p.id
 LEFT JOIN public.uniride_driver_accounts_v17 a ON a.driver_id=p.id
 LEFT JOIN public.buses b ON b.id=a.bus_id
 WHERE p.role='driver';
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'driver_name',b.driver_name) ORDER BY b.name,b.id), '[]'::jsonb)
 INTO bus_rows FROM public.buses b;
 RETURN jsonb_build_object('drivers',driver_rows,'buses',bus_rows);
END $$;

CREATE FUNCTION public.uniride_driver_link_v18(p_driver uuid,p_bus uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_driver AND role='driver') OR NOT EXISTS(SELECT 1 FROM public.buses WHERE id=p_bus) THEN RAISE EXCEPTION 'حساب بدور سائق أو باص غير موجود.'; END IF;
 IF EXISTS(SELECT 1 FROM public.uniride_driver_accounts_v17 a WHERE a.driver_id=p_driver AND a.bus_id<>p_bus AND EXISTS(SELECT 1 FROM public.uniride_driver_transactions_v17 t WHERE t.bus_id=a.bus_id)) THEN RAISE EXCEPTION 'لا يمكن تغيير باص سائق لديه حركات مالية.'; END IF;
 INSERT INTO public.uniride_driver_accounts_v17(driver_id,bus_id,updated_by) VALUES(p_driver,p_bus,auth.uid())
 ON CONFLICT(driver_id) DO UPDATE SET bus_id=EXCLUDED.bus_id,updated_at=now(),updated_by=auth.uid();
END $$;

REVOKE ALL ON FUNCTION public.uniride_driver_admin_list_v18(),public.uniride_driver_link_v18(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_driver_admin_list_v18(),public.uniride_driver_link_v18(uuid,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
