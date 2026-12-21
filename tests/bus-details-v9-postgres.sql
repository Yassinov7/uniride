-- ONLY a fresh disposable uniride_test_* PostgreSQL database. Never Supabase.
-- Uses a minimal fake Storage schema to test the SQL policies without uploads.
\set ON_ERROR_STOP on
\ir postgres-regression.sql
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text);
CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array($1,'/') $$;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage TO anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon,authenticated;
GRANT SELECT ON public.profiles TO anon;
-- A deliberately broad existing policy must not bypass the v9 guards.
CREATE POLICY fixture_broad_storage ON storage.objects FOR ALL TO PUBLIC USING(true) WITH CHECK(true);
\ir ../supabase/manual/20261221_bus_details_and_photos_v9.sql
BEGIN;
CREATE TEMP TABLE bus_financial_before AS SELECT (SELECT sum(balance) FROM public.wallets) balance,(SELECT count(*) FROM public.wallet_transactions) transactions;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','fb17df96-81ef-4b10-80d4-99521abf3e62',true);
INSERT INTO storage.objects(bucket_id,name) VALUES('uniride-bus-photos','fb17df96-81ef-4b10-80d4-99521abf3e62/00000000-0000-4000-8000-000000000910.jpg');
INSERT INTO storage.objects(bucket_id,name) VALUES('uniride-bus-photos','fb17df96-81ef-4b10-80d4-99521abf3e62/00000000-0000-4000-8000-000000000919.jpg');
DO $test$
DECLARE body jsonb:=jsonb_build_object('name','Fixture bus','capacity',14,'driver_name','Fixture driver','plate_number','ABC 123','phone','+963 999 123456','photo_path','fb17df96-81ef-4b10-80d4-99521abf3e62/00000000-0000-4000-8000-000000000910.jpg'); response jsonb;
BEGIN
 response:=public.uniride_bus_save_v9('00000000-0000-4000-8000-000000000020',body,'00000000-0000-4000-8000-000000000911');
 IF response IS DISTINCT FROM public.uniride_bus_save_v9('00000000-0000-4000-8000-000000000020',body,'00000000-0000-4000-8000-000000000911') THEN RAISE EXCEPTION 'Retry changed response'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.uniride_bus_details WHERE bus_id='00000000-0000-4000-8000-000000000020' AND plate_number='ABC 123' AND phone='+963 999 123456') THEN RAISE EXCEPTION 'Bus metadata missing'; END IF;
 BEGIN
  PERFORM public.uniride_bus_save_v9('00000000-0000-4000-8000-000000000020',body||jsonb_build_object('name','different'),'00000000-0000-4000-8000-000000000911');
  RAISE EXCEPTION 'TEST reused key accepted different payload';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST reused key accepted different payload' THEN RAISE; END IF; END;
 PERFORM public.uniride_bus_save_v9('00000000-0000-4000-8000-000000000020',jsonb_build_object('name','Basic edit','capacity',14),'00000000-0000-4000-8000-000000000913');
 IF NOT EXISTS(SELECT 1 FROM public.uniride_bus_details WHERE bus_id='00000000-0000-4000-8000-000000000020' AND phone='+963 999 123456' AND photo_path=body->>'photo_path') THEN RAISE EXCEPTION 'Basic edit erased optional metadata'; END IF;
 BEGIN
  INSERT INTO storage.objects(bucket_id,name) VALUES('uniride-bus-photos','other-account/fake.jpg');
  RAISE EXCEPTION 'TEST foreign upload prefix accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
DO $test$ BEGIN
 IF (SELECT count(*) FROM public.uniride_bus_details)<>1 OR (SELECT count(*) FROM storage.objects WHERE bucket_id='uniride-bus-photos')<>1 THEN RAISE EXCEPTION 'Authenticated student read failed'; END IF;
 BEGIN
  UPDATE public.uniride_bus_details SET phone='99999';
  RAISE EXCEPTION 'TEST student metadata update allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO storage.objects(bucket_id,name) VALUES('uniride-bus-photos','00000000-0000-4000-8000-000000000002/fake.jpg');
  RAISE EXCEPTION 'TEST student storage insert allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.uniride_bus_save_v9(NULL,jsonb_build_object('name','Injected','capacity',1),'00000000-0000-4000-8000-000000000912');
  RAISE EXCEPTION 'TEST student RPC write allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST student RPC write allowed' THEN RAISE; END IF; END;
END $test$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $test$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='uniride-bus-photos') THEN RAISE EXCEPTION 'Anonymous photo access allowed'; END IF;
 BEGIN
  PERFORM 1 FROM public.uniride_bus_details;
  RAISE EXCEPTION 'TEST anonymous phone read allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT balance FROM bus_financial_before) IS DISTINCT FROM (SELECT sum(balance) FROM public.wallets) OR (SELECT transactions FROM bus_financial_before)<>(SELECT count(*) FROM public.wallet_transactions) THEN RAISE EXCEPTION 'Bus metadata changed finances'; END IF;
 IF (SELECT public FROM storage.buckets WHERE id='uniride-bus-photos') THEN RAISE EXCEPTION 'Photos bucket is public'; END IF;
 RAISE NOTICE 'PASS atomic metadata save/retry, admin uploads, student read-only, anonymous refusal and unchanged finances';
END $test$;
ROLLBACK;
