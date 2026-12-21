-- New standalone migration. Existing public buses/fare/ride tables keep their
-- historical data. Optional contact/photo details live behind authenticated RLS.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $guard$ BEGIN
 IF to_regclass('public.uniride_operation_keys_v1') IS NULL THEN RAISE EXCEPTION 'Apply v1 first.'; END IF;
 IF to_regclass('public.uniride_bus_details') IS NOT NULL THEN RAISE EXCEPTION 'Bus details v9 already exists. Do not rerun.'; END IF;
END $guard$;
CREATE TABLE public.uniride_bus_details (
 bus_id uuid PRIMARY KEY REFERENCES public.buses(id) ON DELETE CASCADE,
 plate_number text CHECK(length(plate_number)<=40), phone text CHECK(length(phone)<=40),
 photo_path text CHECK(length(photo_path)<=200), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.uniride_bus_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_bus_details FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.uniride_bus_details TO authenticated;
CREATE POLICY bus_details_read_v9 ON public.uniride_bus_details FOR SELECT TO authenticated USING (
 EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role IN('admin','student'))
);

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('uniride-bus-photos','uniride-bus-photos',false,2097152,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
-- Restrictive guards ensure other broad storage policies cannot expose this
-- private bucket to anonymous callers or enable student writes.
CREATE POLICY bus_photos_read_guard_v9 ON storage.objects AS RESTRICTIVE FOR SELECT TO PUBLIC USING (
 bucket_id<>'uniride-bus-photos' OR EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role IN('admin','student'))
);
CREATE POLICY bus_photos_read_v9 ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='uniride-bus-photos' AND EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role IN('admin','student'))
);
CREATE POLICY bus_photos_linked_guard_v9 ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING (
 bucket_id<>'uniride-bus-photos' OR EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin')
 OR EXISTS(SELECT 1 FROM public.uniride_bus_details WHERE photo_path=storage.objects.name)
);
CREATE POLICY bus_photos_insert_guard_v9 ON storage.objects AS RESTRICTIVE FOR INSERT TO PUBLIC WITH CHECK (
 bucket_id<>'uniride-bus-photos' OR ((storage.foldername(name))[1]=auth.uid()::text AND EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin'))
);
CREATE POLICY bus_photos_insert_v9 ON storage.objects FOR INSERT TO authenticated WITH CHECK (
 bucket_id='uniride-bus-photos' AND (storage.foldername(name))[1]=auth.uid()::text AND EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin')
);
CREATE POLICY bus_photos_update_guard_v9 ON storage.objects AS RESTRICTIVE FOR UPDATE TO PUBLIC USING (bucket_id<>'uniride-bus-photos') WITH CHECK (bucket_id<>'uniride-bus-photos');
CREATE POLICY bus_photos_delete_guard_v9 ON storage.objects AS RESTRICTIVE FOR DELETE TO PUBLIC USING (
 bucket_id<>'uniride-bus-photos' OR (EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') AND NOT EXISTS(SELECT 1 FROM public.uniride_bus_details WHERE photo_path=name))
);

CREATE FUNCTION public.uniride_bus_save_v9(p_id uuid,p_record jsonb,p_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); bid uuid; ledger public.uniride_operation_keys_v1%ROWTYPE; body jsonb;
 bus_name text; driver text; plate text; contact text; photo text; seats integer; output jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF p_key IS NULL OR p_record IS NULL OR jsonb_typeof(p_record)<>'object' THEN RAISE EXCEPTION 'بيانات الباص غير صالحة.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_record) AS f(key) WHERE key NOT IN('name','capacity','driver_name','plate_number','phone','photo_path')) THEN RAISE EXCEPTION 'حقول غير مسموحة.'; END IF;
 IF jsonb_typeof(p_record->'name') IS DISTINCT FROM 'string' OR jsonb_typeof(p_record->'capacity') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'الاسم والسعة مطلوبان.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(p_record) AS f(key,value) WHERE key IN('driver_name','plate_number','phone','photo_path') AND jsonb_typeof(value) NOT IN('string','null')) THEN RAISE EXCEPTION 'بيانات التواصل والصورة غير صالحة.'; END IF;
 IF (p_record->>'capacity')::numeric<>trunc((p_record->>'capacity')::numeric) OR (p_record->>'capacity')::numeric NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'السعة يجب أن تكون بين 1 و1000 مقعد.'; END IF;
 seats:=(p_record->>'capacity')::numeric::integer; bus_name:=btrim(p_record->>'name'); driver:=nullif(btrim(p_record->>'driver_name'),'');
 plate:=nullif(btrim(p_record->>'plate_number'),''); contact:=nullif(btrim(p_record->>'phone'),''); photo:=nullif(p_record->>'photo_path','');
 IF length(bus_name) NOT BETWEEN 1 AND 200 OR length(driver)>200 OR length(plate)>40 OR length(contact)>40 THEN RAISE EXCEPTION 'تحقق من الاسم واللوحة والهاتف.'; END IF;
 IF contact IS NOT NULL AND contact !~ '^\+?[0-9][0-9 ()-]{3,38}[0-9]$' THEN RAISE EXCEPTION 'رقم الهاتف غير صالح.'; END IF;
 IF photo IS NOT NULL AND (photo !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$' OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='uniride-bus-photos' AND name=photo)) THEN RAISE EXCEPTION 'ارفع صورة الباص أولًا أو أزل الصورة المختارة.'; END IF;
 PERFORM pg_advisory_xact_lock(19711219,1);
 body:=jsonb_build_object('id',p_id,'record',p_record);
 SELECT * INTO ledger FROM public.uniride_operation_keys_v1 WHERE operation_key=p_key;
 IF FOUND THEN
  IF ledger.actor_id<>actor OR ledger.action<>'bus-save-v9' OR ledger.payload<>body THEN RAISE EXCEPTION 'مفتاح العملية مستخدم لطلب مختلف.'; END IF;
  RETURN ledger.result;
 END IF;
 INSERT INTO public.uniride_operation_keys_v1(operation_key,actor_id,action,payload) VALUES(p_key,actor,'bus-save-v9',body);
 IF p_id IS NULL THEN
  INSERT INTO public.buses(name,capacity,driver_name) VALUES(bus_name,seats,driver) RETURNING id INTO bid;
 ELSE
  UPDATE public.buses SET name=bus_name,capacity=seats,driver_name=driver WHERE id=p_id RETURNING id INTO bid;
  IF NOT FOUND THEN RAISE EXCEPTION 'الباص غير موجود. حدّث القائمة.'; END IF;
 END IF;
 -- An older open admin tab only knows the basic bus fields. Preserve optional
 -- details unless the request explicitly includes at least one of their keys.
 IF p_id IS NULL OR p_record ?| ARRAY['plate_number','phone','photo_path'] THEN
  INSERT INTO public.uniride_bus_details(bus_id,plate_number,phone,photo_path) VALUES(bid,plate,contact,photo)
  ON CONFLICT(bus_id) DO UPDATE SET plate_number=EXCLUDED.plate_number,phone=EXCLUDED.phone,photo_path=EXCLUDED.photo_path,updated_at=now();
 END IF;
 output:=jsonb_build_array(jsonb_build_object('id',bid));
 UPDATE public.uniride_operation_keys_v1 SET result=output WHERE operation_key=p_key;
 RETURN output;
END $$;
REVOKE ALL ON FUNCTION public.uniride_bus_save_v9(uuid,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.uniride_bus_save_v9(uuid,jsonb,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
