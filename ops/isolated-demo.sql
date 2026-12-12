-- Run only against a newly restored, single-Organization demo database.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path TO pg_catalog, public;
SET LOCAL app.current_org_id = :'organization_id';
SET LOCAL demo.owner = :'owner_id';
SET LOCAL demo.cutoff = :'cutoff';
SET LOCAL demo.app_role = :'app_role';
SET LOCAL demo.database_name = :'database_name';

DO $$
DECLARE
  tenant uuid := current_setting('app.current_org_id')::uuid;
  actor uuid := current_setting('demo.owner')::uuid;
BEGIN
  IF current_database() <> 'demo_' || replace(tenant::text, '-', '')
    OR current_database() <> current_setting('demo.database_name')
    OR NOT public.review_database_matches(tenant, current_setting('demo.cutoff')::date)
    OR NOT EXISTS (SELECT FROM public.organizations WHERE id = tenant AND review_owner_id = actor
      AND status = 'active' AND fiscal_mode = 'off' AND fbr_pos_id IS NULL FOR UPDATE)
    OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname = current_setting('demo.app_role')
      AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreatedb AND NOT rolcreaterole)
    OR to_regnamespace('pgboss') IS NOT NULL OR to_regnamespace('imported') IS NULL
    OR EXISTS (SELECT FROM public.users) OR EXISTS (SELECT FROM public.org_member_policies)
    OR EXISTS (SELECT FROM public.customers WHERE portal_enabled OR live_khata_token IS NOT NULL)
  THEN
    RAISE EXCEPTION 'Expected a clean isolated copy of the authorized review';
  END IF;
END $$;

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS isolated_demo boolean NOT NULL DEFAULT false;
CREATE SCHEMA demo_control;
REVOKE ALL ON SCHEMA demo_control FROM PUBLIC;
CREATE TABLE demo_control.binding (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  organization_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  cutoff date NOT NULL,
  app_role name NOT NULL
);
INSERT INTO demo_control.binding (organization_id, owner_id, cutoff, app_role)
VALUES (:'organization_id', :'owner_id', :'cutoff', :'app_role');

UPDATE public.organizations SET migration_hold = false, review_owner_id = NULL, review_as_of = NULL
WHERE id = :'organization_id' AND migration_hold AND review_owner_id = :'owner_id';
ALTER TABLE public.organizations ADD CONSTRAINT demo_fiscal_off
  CHECK (fiscal_mode = 'off' AND fbr_pos_id IS NULL AND NOT migration_hold
    AND review_owner_id IS NULL AND review_as_of IS NULL AND NOT isolated_demo);
ALTER TABLE public.sales_invoices ADD CONSTRAINT demo_no_submissions
  CHECK (fiscal_status = 'disabled' AND fbr_submitted_at IS NULL AND fbr_invoice_number IS NULL
    AND fbr_qr_payload IS NULL AND fbr_error_json IS NULL);
CREATE FUNCTION demo_control.disable_portal() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.portal_enabled := false;
  NEW.live_khata_token := NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER disable_demo_portal BEFORE INSERT OR UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION demo_control.disable_portal();
ALTER TABLE public.customers ADD CONSTRAINT demo_no_portal CHECK (NOT portal_enabled AND live_khata_token IS NULL);

-- The primary owns sign-in. This row only identifies the actor of local entries.
INSERT INTO public.users (id, name, email) VALUES (:'owner_id', 'Demo owner', 'owner@demo.invalid');
WITH owner_role AS (
  INSERT INTO public.roles (organization_id, name) VALUES (:'organization_id', 'Owner') RETURNING id
)
INSERT INTO public.org_member_policies (organization_id, user_id, role_id, is_org_admin, status)
SELECT :'organization_id', :'owner_id', id, true, 'active' FROM owner_role;

REVOKE ALL ON DATABASE :"database_name" FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public, imported TO :"app_role";
GRANT SELECT ON ALL TABLES IN SCHEMA public, imported TO :"app_role";
REVOKE ALL ON public.auth_sessions, public.auth_accounts, public.auth_verifications, public.auth_two_factors,
  public.users, public.api_keys, public.integration_configs FROM :"app_role";
GRANT SELECT (id, name, email, email_verified, image, phone, two_factor_enabled, preferred_lens,
  preferred_locale, created_at, updated_at) ON public.users TO :"app_role";
-- PostgreSQL requires column UPDATE privilege for the posting policy's FOR SHARE.
GRANT UPDATE (created_at) ON public.org_member_policies TO :"app_role";
CREATE FUNCTION demo_control.block_policy_changes() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Demo authorization comes from the primary Organization' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER demo_member_policy BEFORE UPDATE OR DELETE ON public.org_member_policies
  FOR EACH ROW EXECUTE FUNCTION demo_control.block_policy_changes();
GRANT UPDATE (name, legal_name, ntn, stn, address, phone, email, logo_url, fiscal_year_end_mmdd,
  business_unit_label, updated_at) ON public.organizations TO :"app_role";
-- Voids cancel queued rows. CHECK (false) keeps this table empty.
GRANT UPDATE (status) ON public.fiscal_outbox_events TO :"app_role";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_role";

DO $$
DECLARE
  relation_name text;
  app_role name := current_setting('demo.app_role');
BEGIN
  FOREACH relation_name IN ARRAY ARRAY[
    'auth_accounts','auth_sessions','auth_two_factors','auth_verifications','api_keys','integration_configs',
    'portal_payment_notifications','outbound_messages','fiscal_outbox_events','recurring_templates',
    'recurring_executions','message_balances','message_credits','message_outcomes','message_tariffs','messaging_profiles'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT demo_empty CHECK (false)', relation_name);
  END LOOP;
  FOREACH relation_name IN ARRAY ARRAY[
    'account_month_epochs','account_month_snapshot_manifests','account_monthly_snapshots',
    'account_sections','accounts','approval_requests','assembly_jobs','attachments','audit_logs',
    'bank_reconciliations','boms','branches','budgets','business_units','categories','cheque_books','claims',
    'commission_payouts','cost_layer_consumptions','customers','depreciation_runs','document_drafts',
    'document_sequences','employees','exchange_rates','fixed_assets','fulfillment_notes','fx_revaluations',
    'fx_review_requests','goods_receipt_lines','idempotency_keys','inter_unit_clearing_entries','inventory_cost_layers',
    'invoice_unit_slices','journal_entries','journal_lines','landed_costs','letters_of_credit','org_smart_settings',
    'post_dated_cheques','price_list_customers','price_list_items','price_lists','product_brands','product_uoms',
    'products','projects','purchase_bill_allocations','purchase_order_lines','purchase_orders','quotation_billing_requests',
    'quotation_billings','quotation_policies','receipt_unit_allocations','sales_invoice_lines','sales_invoices',
    'sales_order_lines','sales_orders','sales_receipts','sales_targets','stock_lots','stock_transfers',
    'supplier_bill_expense_lines','supplier_bills','supplier_payments','suppliers','tasks','tax_rates','tax_regions',
    'uoms','warehouses'
  ] LOOP
    IF NOT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = relation_name AND rowsecurity) THEN
      RAISE EXCEPTION 'Expected a tenant table with row security';
    END IF;
    EXECUTE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO %I', relation_name, app_role);
  END LOOP;
END $$;

CREATE FUNCTION public.isolated_demo_matches(tenant uuid, actor uuid, as_of date)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog SET row_security = off AS $$
  SELECT current_database() = 'demo_' || replace(tenant::text, '-', '')
    AND to_regnamespace('pgboss') IS NULL
    AND tenant = nullif(current_setting('app.current_org_id', true), '')::uuid
    AND (SELECT count(*) = 1 FROM public.organizations)
    AND EXISTS (
      SELECT FROM demo_control.binding b JOIN public.organizations o ON o.id = b.organization_id
        JOIN public.org_member_policies p ON p.organization_id = o.id AND p.user_id = b.owner_id
      WHERE b.organization_id = tenant AND b.owner_id = actor AND b.cutoff = as_of
        AND p.is_org_admin AND p.status = 'active' AND o.status = 'active'
        AND o.fiscal_mode = 'off' AND o.fbr_pos_id IS NULL AND NOT o.migration_hold
        AND NOT o.isolated_demo AND o.review_as_of IS NULL AND o.review_owner_id IS NULL
    );
$$;
REVOKE ALL ON FUNCTION public.isolated_demo_matches(uuid,uuid,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.isolated_demo_matches(uuid,uuid,date) TO :"app_role";
GRANT CONNECT ON DATABASE :"database_name" TO :"app_role";
COMMIT;
