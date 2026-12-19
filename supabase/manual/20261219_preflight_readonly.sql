-- Read-only evidence for reviewing the planned upgrade. No DDL or data writes.
BEGIN TRANSACTION READ ONLY;
SELECT version(), current_user;
SELECT c.relname AS table_name, pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity AS rls_enabled, c.relforcerowsecurity AS rls_forced
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN
('profiles','rides','ride_students','wallets','wallet_transactions','ride_requests','ride_request_timings','return_candidates','buses','locations','universities');
SELECT * FROM pg_policies WHERE schemaname='public' AND tablename IN
('profiles','ride_request_timings','buses','locations','universities') ORDER BY tablename,policyname;
SELECT grantee,table_name,privilege_type FROM information_schema.table_privileges
WHERE table_schema='public' AND table_name='profiles' ORDER BY grantee,privilege_type;
SELECT grantee,table_name,column_name,privilege_type FROM information_schema.column_privileges
WHERE table_schema='public' AND table_name='profiles' ORDER BY grantee,column_name,privilege_type;
SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns
WHERE table_schema='public' AND table_name IN ('profiles','buses','locations','universities','ride_request_timings')
ORDER BY table_name,ordinal_position;
SELECT to_regprocedure('public.uniride_admin_action_v1(text,jsonb,uuid)') AS existing_upgrade_function,
       to_regclass('public.uniride_operation_keys_v1') AS existing_operation_table;
SELECT 'rides' AS table_name,count(*) FROM public.rides
UNION ALL SELECT 'ride_students',count(*) FROM public.ride_students
UNION ALL SELECT 'wallets',count(*) FROM public.wallets
UNION ALL SELECT 'wallet_transactions',count(*) FROM public.wallet_transactions;
COMMIT;
