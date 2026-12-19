-- POST-INSTALL verification only. SELECTs catalog/privilege metadata and the
-- configured operator's role; does not execute the RPC or change business rows.
-- Expected: every row has passed=true. Does not prove financial arithmetic.
WITH targets(table_name) AS (VALUES
    ('profiles'), ('rides'), ('ride_students'), ('wallets'),
    ('wallet_transactions'), ('ride_requests'), ('ride_request_timings'),
    ('return_candidates'), ('buses'), ('locations'), ('universities')
), clients(role_name) AS (VALUES ('anon'), ('authenticated')),
objects AS (
    SELECT to_regclass('public.uniride_operation_keys_v1') AS ledger,
           to_regprocedure('public.uniride_admin_action_v1(text,jsonb,uuid)') AS rpc
), expected_policies(table_name,policy_name,command) AS (VALUES
    ('rides','uniride_rpc_insert_v1','INSERT'),
    ('rides','uniride_rpc_update_v1','UPDATE'),
    ('rides','uniride_rpc_delete_v1','DELETE'),
    ('ride_students','uniride_rpc_insert_v1','INSERT'),
    ('ride_students','uniride_rpc_update_v1','UPDATE'),
    ('ride_students','uniride_rpc_delete_v1','DELETE'),
    ('wallet_transactions','uniride_rpc_insert_v1','INSERT'),
    ('wallet_transactions','uniride_rpc_update_v1','UPDATE'),
    ('wallet_transactions','uniride_rpc_delete_v1','DELETE'),
    ('wallets','uniride_rpc_update_v1','UPDATE'),
    ('wallets','uniride_rpc_delete_v1','DELETE'),
    ('wallets','uniride_wallet_read_v1','SELECT'),
    ('ride_students','uniride_link_read_v1','SELECT'),
    ('return_candidates','uniride_return_read_v1','SELECT'),
    ('rides','uniride_ride_read_v1','SELECT'),
    ('wallets','uniride_wallet_initial_v1','INSERT'),
    ('profiles','uniride_profile_initial_v1','INSERT'),
    ('profiles','uniride_profile_delete_v1','DELETE')
), checks(check_name,passed,meaning) AS (
    SELECT '01_rpc_installed',rpc IS NOT NULL,'Expected RPC signature exists' FROM objects
    UNION ALL
    SELECT '02_ledger_private',o.ledger IS NOT NULL AND
        EXISTS(SELECT 1 FROM pg_class WHERE oid=o.ledger AND relrowsecurity) AND
        NOT EXISTS(SELECT 1 FROM clients c WHERE has_table_privilege(c.role_name,o.ledger::oid,
            'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')),
        'Operation ledger exists, has RLS, and has no client table privileges'
    FROM objects o
    UNION ALL
    SELECT '03_rpc_access',o.rpc IS NOT NULL AND
        has_function_privilege('authenticated',o.rpc::oid,'EXECUTE') AND
        NOT has_function_privilege('anon',o.rpc::oid,'EXECUTE'),
        'Authenticated may call RPC; anonymous callers may not (RPC checks admin role)'
    FROM objects o
    UNION ALL
    SELECT '04_rpc_owner_and_path',EXISTS(SELECT 1 FROM pg_proc p JOIN pg_roles r ON r.oid=p.proowner
        WHERE p.oid=o.rpc::oid AND r.rolname='postgres' AND p.prosecdef
        AND 'search_path=pg_catalog'=ANY(p.proconfig)),
        'RPC is SECURITY DEFINER, owned by postgres, with the fixed search path'
    FROM objects o
    UNION ALL
    SELECT '05_client_truncate_revoked',NOT EXISTS(
        SELECT 1 FROM targets t CROSS JOIN clients c
        WHERE to_regclass(format('public.%I',t.table_name)) IS NULL OR
            has_table_privilege(c.role_name,to_regclass(format('public.%I',t.table_name))::oid,'TRUNCATE')),
        'Neither client role can TRUNCATE any of the eleven application tables'
    UNION ALL
    SELECT '06_editable_profile_fields',NOT EXISTS(
        SELECT 1 FROM (VALUES ('full_name'),('gender'),('phone'),('university_id'),('location_id'),('fcm_token')) AS editable(column_name)
        WHERE NOT has_column_privilege('authenticated','public.profiles',editable.column_name,'UPDATE')),
        'Profile editing and existing notification token updates remain permitted by grants'
    UNION ALL
    SELECT '07_immutable_profile_fields',NOT EXISTS(
        SELECT 1 FROM clients c CROSS JOIN (VALUES ('id'),('role'),('created_at')) AS immutable(column_name)
        WHERE has_column_privilege(c.role_name,'public.profiles',immutable.column_name,'UPDATE')),
        'Client roles have no UPDATE privilege on id, role or created_at'
    UNION ALL
    SELECT '08_restrictive_policies',NOT EXISTS(
        SELECT 1 FROM expected_policies e WHERE NOT EXISTS(
            SELECT 1 FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=e.table_name
            AND p.policyname=e.policy_name AND p.cmd=e.command AND p.permissive='RESTRICTIVE'
            AND p.roles::text[] @> ARRAY['anon','authenticated']::text[])),
        'All eighteen named restrictive policies exist for the expected commands and roles'
    UNION ALL
    SELECT '09_rls_enabled',NOT EXISTS(
        SELECT 1 FROM targets t WHERE NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relname=t.table_name AND c.relrowsecurity)),
        'All eleven application tables still have RLS enabled'
    UNION ALL
    SELECT '10_financial_operator',EXISTS(SELECT 1 FROM public.profiles
        WHERE id='fb17df96-81ef-4b10-80d4-99521abf3e62'::uuid AND role='admin'),
        'The existing authorized financial operator still has the admin profile role'
)
SELECT check_name,COALESCE(passed,false) AS passed,meaning FROM checks ORDER BY check_name;
