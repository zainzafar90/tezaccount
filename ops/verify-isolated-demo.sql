-- Run after restore as the database owner, before enabling demo routing.
\set ON_ERROR_STOP on
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL app.current_org_id = :'organization_id';
SET LOCAL demo.owner = :'owner_id';
SET LOCAL demo.cutoff = :'cutoff';
SET LOCAL demo.app_role = :'app_role';

DO $$
DECLARE
  relation_name text;
BEGIN
  IF current_setting('default_transaction_read_only') <> 'off'
    OR to_regnamespace('pgboss') IS NOT NULL
    OR (SELECT count(*) FROM public.org_member_policies) <> 1
    OR (SELECT count(*) FROM public.users) <> 1
    OR EXISTS (SELECT FROM public.customers WHERE portal_enabled OR live_khata_token IS NOT NULL)
    OR EXISTS (SELECT FROM public.sales_invoices WHERE fiscal_status IS DISTINCT FROM 'disabled')
    OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgname = 'demo_member_policy'
      AND tgrelid = 'public.org_member_policies'::regclass AND tgenabled IN ('O','A'))
    OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgname = 'disable_demo_portal'
      AND tgrelid = 'public.customers'::regclass AND tgenabled IN ('O','A'))
  THEN
    RAISE EXCEPTION 'Invalid demo state';
  END IF;

  FOREACH relation_name IN ARRAY ARRAY[
    'auth_accounts','auth_sessions','auth_two_factors','auth_verifications','api_keys','integration_configs',
    'portal_payment_notifications','outbound_messages','fiscal_outbox_events','recurring_templates',
    'recurring_executions','message_balances','message_credits','message_outcomes','message_tariffs','messaging_profiles'
  ] LOOP
    IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = format('public.%I', relation_name)::regclass
      AND conname = 'demo_empty' AND contype = 'c' AND convalidated AND pg_get_expr(conbin, conrelid) = 'false')
      OR has_table_privilege(current_setting('demo.app_role'), format('public.%I', relation_name), 'INSERT,DELETE,TRUNCATE')
    THEN
      RAISE EXCEPTION 'Missing demo restriction on %', relation_name;
    END IF;
  END LOOP;
END $$;

SET LOCAL ROLE :"app_role";
DO $$
DECLARE
  tenant uuid := current_setting('app.current_org_id')::uuid;
  actor uuid := current_setting('demo.owner')::uuid;
  cutoff date := current_setting('demo.cutoff')::date;
BEGIN
  IF public.isolated_demo_matches(tenant, actor, cutoff) IS DISTINCT FROM true
    OR public.isolated_demo_matches(tenant, gen_random_uuid(), cutoff) IS DISTINCT FROM false
    OR public.isolated_demo_matches(tenant, actor, cutoff + 1) IS DISTINCT FROM false
    OR NOT row_security_active('public.organizations')
    OR NOT has_database_privilege(current_database(), 'CONNECT')
    OR has_schema_privilege('demo_control', 'USAGE')
    OR has_column_privilege('public.organizations', 'fiscal_mode', 'UPDATE')
    OR NOT has_column_privilege('public.org_member_policies', 'created_at', 'UPDATE')
    OR NOT has_column_privilege('public.fiscal_outbox_events', 'status', 'UPDATE')
    OR NOT has_table_privilege('public.sales_invoices', 'INSERT')
    OR NOT has_table_privilege('public.journal_lines', 'INSERT')
    OR NOT has_table_privilege('public.supplier_bills', 'INSERT')
  THEN
    RAISE EXCEPTION 'Invalid app role or demo binding';
  END IF;
END $$;
ROLLBACK;
