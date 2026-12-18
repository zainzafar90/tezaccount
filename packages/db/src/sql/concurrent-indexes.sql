-- Non-blocking online index changes applied outside a transaction block before rls-and-invariants.sql.
DROP INDEX CONCURRENTLY IF EXISTS idx_jl_org_entry;
DROP INDEX CONCURRENTLY IF EXISTS idx_jl_org_account;
DROP INDEX CONCURRENTLY IF EXISTS idx_jl_org_party;
DROP INDEX CONCURRENTLY IF EXISTS idx_jl_org_project;
DROP INDEX CONCURRENTLY IF EXISTS idx_sil_org_invoice;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_jl_org_party_cov
  ON journal_lines (organization_id, party_type, party_id)
  INCLUDE (account_id, journal_entry_id, debit_base_minor, credit_base_minor)
  WHERE party_id IS NOT NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_jl_org_project_active
  ON journal_lines (organization_id, project_id)
  WHERE project_id IS NOT NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_si_org_open_ar
  ON sales_invoices (organization_id, balance_due_minor DESC, due_date, customer_id)
  INCLUDE (invoice_number)
  WHERE doc_type = 'SI' AND status IN ('approved', 'partially_paid') AND balance_due_minor > 0;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_vi_org_open_ap
  ON supplier_bills (organization_id, balance_due_minor DESC, due_date, supplier_id)
  INCLUDE (bill_number)
  WHERE doc_type = 'VI' AND status IN ('approved', 'partially_paid') AND balance_due_minor > 0;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_sil_org_invoice_cov
  ON sales_invoice_lines (organization_id, invoice_id)
  INCLUDE (product_id, business_unit_id, qty_base, discount_minor, tax_minor, line_total_minor);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_sr_org_active_cash
  ON sales_receipts (organization_id)
  INCLUDE (cash_amount_minor)
  WHERE status <> 'voided';

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_inv_slices_org_open
  ON invoice_unit_slices (organization_id, document_type, document_id)
  INCLUDE (business_unit_id, remaining_amount_minor)
  WHERE remaining_amount_minor > 0;
