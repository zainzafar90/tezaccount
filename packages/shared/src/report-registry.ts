import { ANALYTICAL_PRESETS, analyticalPreset } from './analytical-presets.js';
import { PDC_STATUSES } from './enums.js';

export type ReportCategory =
  | 'management'
  | 'sales'
  | 'purchases'
  | 'cash_bank'
  | 'inventory'
  | 'taxation'
  | 'projects'
  | 'manufacturing'
  | 'fixed_assets'
  | 'analytical'
  | 'business_units'
  | 'governance';

export type ReportPlanTier = 'starter' | 'prime' | 'advanced_plus' | 'executive' | 'addon_analytical';

export interface ReportPresetDefinition {
  label: string;
  variant: string;
}

export interface ReportEngineDefinition {
  id: string;
  name: string;
  category: ReportCategory;
  presetCount: number;
  planRequired: ReportPlanTier;
  supportsCashBasis?: boolean;
  partyScope?: 'customer' | 'supplier' | 'both';
  description: string;
  presets: ReportPresetDefinition[];
  samplePresets: string[];
}

type PresetRow = [label: string, variant: string];

type EngineHead = [id: string, name: string, category: ReportCategory, planRequired: ReportPlanTier];

type EngineFlags = Pick<ReportEngineDefinition, 'supportsCashBasis' | 'partyScope'>;

function engine([id, name, category, planRequired]: EngineHead, description: string, rows: PresetRow[], flags: EngineFlags = {}): ReportEngineDefinition {
  const presets = rows.map(([label, variant]) => ({ label, variant }));

  return { id, name, category, planRequired, ...flags, description, presets, presetCount: presets.length, samplePresets: rows.map(([label]) => label) };
}

/* Every preset maps to a live SQL variant */
export const REPORT_ENGINES: ReportEngineDefinition[] = [
  engine(['financial_statements', 'Financial Statements (P&L, Balance Sheet, Trial Balance)', 'management', 'starter'],
    'Accrual and Cash-Basis Trial Balance, Profit & Loss Account, and Balance Sheet.', [
      ['Trial Balance', 'trial_balance'], ['Profit & Loss Account', 'profit_and_loss'], ['Balance Sheet', 'balance_sheet'],
      ['Profit & Loss Account Summary', 'profit_and_loss_summary'], ['Profit & Loss Account Detailed', 'profit_and_loss_detailed'],
      ['Income Statement', 'income_statement'], ['Periodic Balance Sheet', 'periodic_balance_sheet'], ['Periodic Trial Balance', 'periodic_trial_balance'],
      ['Nominal Accounts List', 'nominal_directory'], ['Trial Balance (6 Columns)', 'trial_balance_six_columns'],
      ['Expenses Nominal Summary', 'expense_nominal_summary'], ['Profit & Loss Account Comparative Details', 'profit_and_loss_comparative'],
    ], { supportsCashBasis: true }),
  engine(['ledger_activity', 'General Ledger & Journal Day Book', 'management', 'starter'],
    'Nominal Activities with running debits/credits and Journal Day Book.', [
      ['Nominal Activities', 'nominal_activities'], ['Journal Day Book', 'journal_day_book'],
    ], { supportsCashBasis: true }),
  engine(['business_unit_settlement', 'Business Units — Tranche Cash, AR & Partner Settlement', 'business_units', 'starter'],
    'Per-division P&L, cash collected, open AR tranches, and inter-division clearing.', [
      ['Division Cashbox & Tranche Settlement', 'division_settlement'], ['Inter-Division Clearing Ledger', 'division_clearing'],
    ]),
  engine(['warranty_claims_rma', 'Shelf-Warranty Alerts, Claims & Supplier RMA', 'inventory', 'starter'],
    'Dual-clock supplier shelf-warranty countdowns, FEFO expiry alerts, customer claims, and quarantine RMA stock.', [
      ['Expiring Supplier Shelf-Warranty Stock', 'shelf_warranty'], ['Physical Shelf-Life FEFO Alerts', 'fefo_expiry'],
      ['Customer Warranty Claims Register', 'claims_register'], ['Open Supplier RMA Recovery', 'open_rma'],
      ['Quarantine Claim Stock Valuation', 'quarantine_stock'],
    ]),
  engine(['sales_register', 'Sales & Credit Notes Register', 'sales', 'starter'],
    'Posted Sales Invoices (SI) and Sales Credit Notes (SC) with tax and balance tracking.', [
      ['Sale Invoices/Credits (By Date)', 'sales_by_date'], ['Sale Summary (By Customers)', 'sales_by_customer'],
      ['Sale Invoices/Credits Detail (By Date)', 'sales_detail'], ['Sale Summary (By Date)', 'sales_daily'],
      ['Sale Invoices/Credits Detail (By Customer/Product)', 'sales_party_lines'], ['Customer Products Sale Summary', 'sales_customer_products'],
      ['Product Sale Summary', 'sales_products'], ['Category Sale Summary', 'sales_categories'], ['Product Sale Summary (By Batch)', 'sales_batches'],
      ['Customer Products', 'sales_customer_history'], ['Sale Invoices/Credits Detail (By Invoice)', 'sales_invoice_lines'],
      ['Unpaid Sale Invoices/Credits (By Date)', 'sales_unpaid'], ['Part Paid Sale Invoices/Credits (By Date)', 'sales_partial'],
      ['Sale Invoices/Credits with Recovery Detail (By Date)', 'sales_recovery_date'],
      ['Sale Invoices/Credits with Recovery Detail (By Customer)', 'sales_recovery_customer'], ['Customer Opening Balance', 'sales_opening'],
      ['Customer Performance', 'sales_customer_performance'], ['Product Performance', 'sales_product_performance'],
      ['Customer Field Activity Summary', 'sales_customer_field'], ['Sale Summary by Product Field', 'sales_product_field'],
      ['Customers by Last Sale', 'sales_customer_recency'], ['Products by Last Sale', 'sales_product_recency'],
    ], { partyScope: 'customer' }),
  engine(['receivables_aging', 'Receivables, Recovery & Aged Debtors', 'sales', 'starter'],
    'Historical point-in-time Aged Debtors Summary and open customer receivable buckets.', [
      ['Aged Debtors Summary', 'aged_debtors'], ['Sale Recovery (By Date)', 'receipts_register'],
      ['Sale Recovery with Invoice Detail (By Date)', 'receipts_allocations'], ['Un Allocated Sales Recovery (By Date)', 'receipts_unallocated'],
      ['Aged Debtors Detail (By Date)', 'aged_debtors_detail'], ['Sale Recovery Summary (By Date)', 'receipts_daily'],
      ['Sale Recovery Summary (By Customers)', 'receipts_by_customer'], ['Sale Recovery (By Creation Date)', 'receipts_by_creation'],
      ['Sale Recovery with Invoice Data (Receipt Date)', 'receipts_invoice_recovery'],
      ['Sale Recovery with Invoice Data (Invoice Date)', 'receipts_invoice_recovery_by_invoice_date'], ['Customers Variance Summary', 'customers_variance'],
      ['Customers Variance by Recovery', 'customers_variance_recovery'], ['Customers Variance by Period', 'customers_variance_period'],
      ['Sales and Recovery Data with Comparative', 'recovery_comparative'],
    ], { partyScope: 'customer' }),
  engine(['party_statements', 'Customer, Supplier & Combined Statements', 'sales', 'starter'],
    'GL-reconciled Customer, Supplier, and Combined Contra party balance summaries.', [
      ['Customer Balances Statement', 'customer_summary'], ['Supplier Balances Statement', 'supplier_summary'],
      ['Combined Account Balances Summary', 'combined_summary'], ['Customer Statement', 'customer_statement'],
      ['Customer Statement (Invoice Detail)', 'customer_statement_detail'], ['Customer Statement Outstanding Items', 'customer_outstanding'],
      ['Customer List', 'customer_directory'], ['Supplier Statement', 'supplier_statement'], ['Supplier List', 'supplier_directory'],
      ['Supplier Statement (Invoice Detail)', 'supplier_statement_detail'], ['Customers Activity Summary', 'customer_activity'],
      ['Supplier Activity Summary', 'supplier_activity'], ['Combined Account Activity Summary', 'combined_activity'],
      ['Combined Account Statement', 'combined_statement'], ['Combined Account Statement (Invoice Detail)', 'combined_statement_detail'],
      ['Sale Invoices Statement Detail', 'customer_invoice_statement_detail'],
    ], { partyScope: 'both' }),
  engine(['order_pipeline', 'Quotations, Sales Orders & Purchase Orders', 'sales', 'starter'],
    '3-way Ordered, Dispatched/Received, and Invoiced/Billed status across SQ, SO, and PO.', [
      ['Sale Orders Detail Pending', 'so_pending'], ['Purchase Orders Detail Pending', 'po_pending'], ['Sale Quotations By Date', 'sq_by_date'],
      ['Sale Quotations By Status', 'sq_by_status'], ['Sale Quotations Detail By Date', 'sq_detail'], ['Sale Quotations Detail OverBilled', 'sq_overbilled'],
      ['Sale Quotations Summary By Products', 'sq_products'], ['Sale Quotations Detail Closed', 'sq_closed'], ['Sale Quotations Detail Pending', 'sq_pending'],
      ['Aged Sale Quotations Detail (Currently Open)', 'sq_aged_pending'], ['Sale Quotations Summary By Customer', 'sq_by_customer'],
      ['Rejected Sale Quotations', 'sq_rejected'], ['Rejected Sale Quotations Detail', 'sq_rejected_detail'], ['Rejected Sale Orders', 'so_rejected'],
      ['Rejected Sale Orders Detail', 'so_rejected_detail'], ['Rejected Purchase Orders', 'po_rejected'],
      ['Rejected Purchase Orders Detail', 'po_rejected_detail'], ['Sale Orders By Date', 'so_by_date'], ['Sale Orders By Status', 'so_by_status'],
      ['Sale Orders Detail By Date', 'so_detail'], ['Aged Sale Orders Detail (Currently Open)', 'so_aged_pending'],
      ['Sale Orders Summary By Products', 'so_products'], ['Sale Orders Detail Closed', 'so_closed'], ['Sale Orders Detail OverBilled', 'so_overbilled'],
      ['Sale Orders Summary By Customer', 'so_by_customer'], ['Purchase Orders By Date', 'po_by_date'], ['Purchase Orders By Status', 'po_by_status'],
      ['Purchase Orders Detail By Date', 'po_detail'], ['Purchase Orders Summary By Products', 'po_products'], ['Purchase Orders Detail Closed', 'po_closed'],
      ['Purchase Orders Detail OverBilled', 'po_overbilled'], ['Purchase Orders Summary By Supplier', 'po_by_supplier'],
    ], { partyScope: 'both' }),
  engine(['fulfillment_notes', 'GDN & GRN Fulfillment Registers', 'inventory', 'starter'],
    'Goods Dispatch Notes (GDN) and Goods Receipt Notes (GRN) fulfillment tracking.', [
      ['Goods Dispatch Note (By Date)', 'gdn_register'], ['Goods Receipt Note (By Supplier)', 'grn_register'],
      ['Goods Dispatch Note Detail (By Date)', 'gdn_detail'], ['Goods Dispatch Note Product Summary', 'gdn_products'],
      ['Goods Dispatch Note Product Summary (By Customer)', 'gdn_party_products'],
      ['Goods Dispatch Note Product Summary (By Location)', 'gdn_location_products'], ['Pending Invoice GDN (By Date)', 'gdn_pending'],
      ['Pending Invoice GDN Detail (By Date)', 'gdn_pending_detail'], ['Pending Invoice GDN Product Summary', 'gdn_pending_products'],
      ['Pending Invoice GDN Summary (By Customer)', 'gdn_pending_party'], ['Pending Invoice GDN Product Summary (By Location)', 'gdn_pending_location'],
      ['Goods Receipt Note (By Date)', 'grn_by_date'], ['Goods Receipt Note Detail (By Date)', 'grn_detail'],
      ['Goods Receipt Note Product Summary', 'grn_products'], ['Goods Receipt Note Product Summary (By Supplier)', 'grn_party_products'],
      ['Goods Receipt Note Product Summary (By Location)', 'grn_location_products'], ['Pending Bill GRN (By Date)', 'grn_pending'],
      ['Pending Bill GRN Detail (By Date)', 'grn_pending_detail'], ['Pending Bill GRN Product Summary', 'grn_pending_products'],
      ['Pending Bill GRN Summary (By Supplier)', 'grn_pending_party'], ['Pending Bill GRN Product Summary (By Location)', 'grn_pending_location'],
    ], { partyScope: 'both' }),
  engine(['purchase_payables', 'Purchases, Payables & Aged Creditors', 'purchases', 'starter'],
    'Historical point-in-time Aged Creditors Summary and supplier payable buckets.', [
      ['Aged Creditors Summary', 'aged_creditors'], ['Purchase Bills/Credits (By Supplier)', 'bills_by_supplier'],
      ['FX Bills & Credits Detail', 'fx_bills_detail'], ['Purchase Bills/Credits (By Date)', 'bills_by_date'], ['Purchase Summary (By Date)', 'bills_daily'],
      ['Purchase Summary (By Suppliers)', 'bills_summary'], ['Bill Payment with Bill Detail (By Date)', 'payments_allocations'],
      ['Unpaid Supplier Bills/Credits (By Date)', 'bills_unpaid'], ['Part Paid Supplier Bills/Credits (By Date)', 'bills_partial'],
      ['Purchase Bills/Credits Detail (By Date)', 'bills_detail'], ['Purchase Bills/Credits Detail (By Supplier)', 'bills_detail_supplier'],
      ['Purchase Bills/Credits with Payment Detail (By Date)', 'bills_payment_date'],
      ['Purchase Bills/Credits with Payment Detail (By Supplier)', 'bills_payment_supplier'], ['Supplier Opening Balance', 'bills_opening'],
      ['Product Purchase Detail (By Date)', 'bills_products_date'], ['Product Purchase Detail (By Product)', 'bills_products_detail'],
      ['Product Purchase Summary', 'bills_products_summary'], ['Supplier Payments (By Date)', 'payments_register'],
      ['Unallocated Supplier Payments (By Date)', 'payments_unallocated'], ['Aged Creditors Detail (By Date)', 'aged_creditors_detail'],
    ], { partyScope: 'supplier' }),
  engine(['cash_bank_reconciliation', 'Cash, Bank & Reconciliation Suite', 'cash_bank', 'starter'],
    'Live Cashbox & Bank account balances, statement reconciliation, and Post-Dated Cheques.', [
      ['Bank Balances', 'bank_balances'], ['Post-Dated Cheques', 'pdc_register'], ['Customer Post-Dated Cheques', 'pdc_customer'],
      ['Supplier Post-Dated Cheques', 'pdc_supplier'], ['Bank Sales Receipts', 'bank_sales_receipts'], ['Supplier Payments', 'bank_supplier_payments'],
      ['Bank Receipts', 'bank_receipts'], ['Bank Payments', 'bank_payments'], ['Bank Transfers', 'bank_transfers'],
      ['Bank Activity Summary', 'bank_activity_summary'], ['Grouped Bank Activity', 'bank_grouped'], ['Bank Activity', 'bank_activity'],
      ['Bank Reconciled Items', 'bank_reconciled'], ['Bank Un-Reconciled Items', 'bank_unreconciled'], ['Bank Reconciliation', 'bank_reconciliation'],
      ['Bank Activity Summary (By Type)', 'bank_by_type'],
    ], { partyScope: 'both' }),
  engine(['inventory_valuation', 'Inventory Stock, Valuation & Price Lists', 'inventory', 'starter'],
    'Historical FIFO + Landed Stock Valuation, Batch Stock, Low Stock, Out of Stock, and Wholesale Price Lists.', [
      ['Stock Valuation (By Location)', 'stock_valuation'], ['Product Stock (By Location / Batch)', 'stock_by_batch'], ['Products List', 'products_list'],
      ['Opening Stock', 'opening_stock'], ['Finished Products Stock Statement', 'finished_stock'], ['Stock Movement', 'stock_movement'],
      ['Advanced Stock Quantity', 'advanced_stock'], ['Multi-Unit Price List', 'multi_unit_price'], ['Stock Transfer Detail', 'transfer_detail'],
      ['Stock Transfer Summary', 'transfer_summary'], ['Quantity Summary By Transaction', 'qty_transaction'],
      ['Product Stock Sales Purchases Summary', 'stock_sales_purchases'], ['Inventory Transactions Summary By Product', 'stock_product_totals'],
      ['Stock Adjustment Detail (By Date)', 'adjustment_detail'], ['Product Rates', 'product_rates'], ['Low Stock', 'low_stock'],
      ['Out of Stock', 'out_of_stock'], ['Price List', 'price_list'],
    ]),
  engine(['serial_trace', 'Serial & Lot Traceability', 'inventory', 'executive'],
    'Forward and backward stock lot and serial traceability across warehouses.', [
      ['Serial & Lot Trace', 'serial_trace'], ['Serial Stock', 'serial_stock'], ['Serial Sales', 'serial_sales'],
      ['Serial Reconciliation', 'serial_reconciliation'], ['Product Activity', 'product_activity'], ['Stock Quantity', 'stock_quantity'],
    ]),
  engine(['landed_cost_lc', 'Landed Cost & Letter of Credit', 'purchases', 'advanced_plus'],
    'Customs/freight landed cost capitalizations and import Letters of Credit.', [
      ['Landed Cost Detail', 'landed_cost'], ['Letter of Credit Statement', 'lc_statement'],
    ]),
  engine(['tax_compliance', 'GST, ADT & FED Tax Compliance + IRIS Annexures', 'taxation', 'starter'],
    'GST on Sales Invoices and Supplier Bills, ADT and FED control movements, tax rates and the IRIS H1 stock statement.', [
      ['GST Return Summary', 'gst_summary'], ['GST Sales Invoices and Credits', 'gst_sales_detail'], ['GST Supplier Bills and Credits', 'gst_bills_detail'],
      ['GST Document Detail', 'gst_detail'], ['GST Annual Overview by Month', 'gst_annual'], ['Output GST by Posted Rate', 'gst_sales_rate'],
      ['GST Sales by Date', 'gst_sales_daily'], ['GST Purchases by Date', 'gst_bills_daily'], ['GST Sales by Customer', 'gst_sales_customer'],
      ['GST Purchases by Supplier', 'gst_bills_supplier'], ['GST Rates List', 'gst_rates'], ['GST Sales Lines by Posted Rate', 'gst_sales_lines'],
      ['ADT Control Movements by Month', 'adt_annual'], ['ADT Control Activity by Voucher', 'adt_control_detail'],
      ['ADT Control Summary by Linked Rate Code', 'adt_control_rate'], ['ADT Rates List', 'adt_rates'], ['FED Control Movements by Month', 'fed_annual'],
      ['FED Control Activity by Voucher', 'fed_control_detail'], ['FED Control Summary by Linked Rate Code', 'fed_control_rate'],
      ['FED Rates List', 'fed_rates'], ['Annexure H1 — All Products Stock Statement (IRIS)', 'iris_h1'], ['Supplier Purchases & Input Tax', 'iris_j'],
    ]),
  engine(['wht_compliance', 'Customer & Supplier Withholding Tax (WHT)', 'taxation', 'starter'],
    'Withholding tax deductions on settlements and FBR WHT payment logs.', [
      ['WHT Deduction and Payment Summary', 'wht_summary'], ['Sales Invoices with WHT by Date', 'wht_sales_deductions_date'],
      ['Sales Invoices with WHT by Customer', 'wht_sales_deductions_customer'], ['Customer WHT by Date', 'wht_advance_daily'],
      ['Customer WHT by Customer', 'wht_advance_customer'], ['Customer WHT by Month', 'wht_advance_monthly'],
      ['Customer WHT Vouchers Without Recorded Rates', 'wht_advance_unrated'], ['Sales Invoices and Credits with Allocated WHT by Date', 'wht_sales_date'],
      ['Sales Invoices and Credits with Allocated WHT by Customer', 'wht_sales_customer'], ['Supplier Bills with WHT by Date', 'wht_bills_deductions_date'],
      ['Supplier Bills with WHT by Supplier', 'wht_bills_deductions_supplier'], ['WHT Deductions by Date', 'wht_deductions_daily'],
      ['WHT Deductions by Supplier', 'wht_deductions_supplier'], ['FBR WHT Payments by Date', 'wht_remittances'],
      ['FBR WHT Payment Summary by Date', 'wht_remittances_daily'], ['WHT Deductions and FBR Payments by Month', 'wht_monthly'],
      ['Supplier WHT Deductions and Unassigned FBR Payments', 'wht_deductions_supplier_control'], ['WHT Deductions by Rate Code', 'wht_deductions_rate'],
      ['WHT Rates List', 'wht_rates'], ['Supplier Bills and Credits with Allocated WHT by Date', 'wht_bills_date'],
      ['Supplier Bills and Credits with Allocated WHT by Supplier', 'wht_bills_supplier'],
    ]),
  engine(['workforce_commissions', 'Workforce Commissions & Sales Targets', 'sales', 'starter'],
    'Salesperson revenue targets vs actuals and commission accrual/payout statements.', [
      ['Sales Target vs Actual', 'targets_actual'], ['Commission Statement', 'commissions'], ['Sales by Salesperson Summary', 'seller_summary'],
      ['Sales by Salesperson Detail', 'seller_detail'], ['Salesperson Performance', 'seller_performance'],
      ['Customer Coverage by Salesperson', 'seller_coverage'], ['Commission Payable Summary', 'commission_payable'],
      ['Employee Master (Commission)', 'employee_rates'], ['Pipeline by Salesperson', 'seller_pipeline'], ['Top Performers', 'seller_ranking'],
      ['Commission by Salesperson', 'commission_by_seller'], ['Brand Commission Estimates by Product', 'commission_brands'],
      ['Commission Changes After Accrual', 'commission_changes'], ['Posted Commission Statement', 'commission_accruals'],
      ['Invoice Commission Estimates by Salesperson and Product Attribution', 'commission_seller_products'],
      ['Invoice Commission Estimates by Product Attribution', 'commission_products'],
    ]),
  engine(['projects_accounting', 'Project Accounting & Profitability', 'projects', 'starter'],
    'Project-tagged revenue, expenses, and net profit summary.', [
      ['Project Profit & Loss Account', 'project_pnl'], ['Project Listing', 'project_listing'], ['Project Nominal Activity', 'project_activity'],
      ['Project Payments', 'project_payments'], ['Project Receipts', 'project_receipts'], ['Project Cash Flow', 'project_cash_flow'],
      ['Project Cash Flow Summary', 'project_cash_summary'],
    ]),
  engine(['manufacturing_costing', 'Manufacturing & Assembly Costing', 'manufacturing', 'executive'],
    'Bill of Materials assembly job costs and finished goods output.', [
      ['Assembly Jobs List', 'assembly_jobs'], ['Job Component Costs by Finished Product', 'assembly_components'],
      ['Daily Job Cost Summary', 'assembly_costs_daily'], ['Job Cost Summary by Finished Product', 'assembly_costs_by_product'],
      ['Assembly Product Quantity Details', 'assembly_quantities'], ['Assembly Nominal Activity', 'assembly_nominals'],
      ['Assembly Quantities by Product', 'assembly_quantities_by_product'],
    ]),
  engine(['budget_variance', 'Budget vs Actual Variance', 'management', 'executive'],
    'Fiscal budget allocations vs posted ledger actuals and variance analysis.', [
      ['Budget Income Statement', 'budget_variance'], ['Budget Profit & Loss Account Detailed', 'budget_profit_detail'],
      ['Profit & Loss Account with Budget Comparative Details', 'budget_profit_comparative'],
      ['Project Profit & Loss Account with Budget Comparative Details', 'project_budget_comparative'],
    ]),
  engine(['fixed_assets', 'Fixed Assets & Depreciation Schedules', 'fixed_assets', 'executive'],
    'Fixed asset capitalization register, accumulated depreciation, and net book value.', [
      ['Fixed Asset Register', 'asset_register'], ['Fixed Asset Details', 'asset_details'], ['Depreciation Details', 'asset_depreciation'],
      ['Depreciation Journals', 'asset_depreciation_journals'], ['Disposal Details', 'asset_disposal'], ['Disposal Journals', 'asset_disposal_journals'],
    ]),
  engine(['analytical_crosstab', 'Analytical 12-Month Pivots', 'analytical', 'addon_analytical'],
    'Monthly measures for sales, purchases, orders, settlements, banking and Nominals.',
    ANALYTICAL_PRESETS.map(({ label, variant }): PresetRow => [label, variant])),
  engine(['governance_audit', 'Audit Trail & User Access Logs', 'governance', 'starter'],
    'Immutable append-only audit trail recording creation, posting, and voiding actors.', [
      ['Log List Report', 'audit_log'], ['User List', 'organization_users'],
    ]),
];

export const TOTAL_REPORT_PRESETS = REPORT_ENGINES.reduce((acc, r) => acc + r.presetCount, 0);

const LEGACY_PRESETS = new Map([
  ['inventory_valuation:inventory valuation', 'stock_valuation'],
  ['sales_register:sales invoice list', 'sales_by_date'],
  ['tax_compliance:annexure j — finished products stock statement (iris)', 'iris_j'],
]);

export function resolveReportVariant(engineId: string, presetName?: string): string {
  const engine = REPORT_ENGINES.find((e) => e.id === engineId);

  if (!engine || engine.presets.length === 0) {
    return 'default';
  }

  if (!presetName) {
    return engine.presets[0]?.variant ?? 'default';
  }

  const key = presetName.trim().toLowerCase();
  const match = engine.presets.find(p => p.label.toLowerCase() === key || p.variant === key);

  return match?.variant ?? LEGACY_PRESETS.get(engineId + ':' + key) ?? 'default';
}

const STATUS_OPTIONS: Record<string, readonly string[]> = {
  sq: ['pending_approval', 'awaiting_acceptance', 'review_rejected', 'customer_declined', 'accepted', 'in_progress', 'ordered', 'invoiced', 'rejected', 'cancelled'],
  so: ['pending_approval', 'rejected', 'approved', 'partially_dispatched', 'dispatched', 'partially_invoiced', 'completed', 'fulfilled'],
  po: ['pending_approval', 'rejected', 'approved', 'partially_fulfilled', 'fulfilled', 'voided'],
  gdn: ['dispatched', 'invoiced', 'cancelled'],
  grn: ['received', 'voided'],
  pdc: PDC_STATUSES,
  assembly: ['completed'],
};

const REPORT_STATUSES: Record<string, readonly string[]> = {
  sq_aged_pending: ['in_progress', 'accepted', 'awaiting_acceptance'], so_aged_pending: ['approved', 'partially_dispatched', 'dispatched', 'partially_invoiced'],
  sq_overbilled: ['ordered', 'invoiced'], sq_pending: ['in_progress', 'accepted', 'awaiting_acceptance'], sq_closed: ['ordered', 'invoiced'],
  sq_rejected: ['rejected', 'review_rejected', 'customer_declined'], sq_rejected_detail: ['rejected', 'review_rejected', 'customer_declined'],
  so_rejected: ['rejected'], so_rejected_detail: ['rejected'],
  po_rejected: ['rejected'], po_rejected_detail: ['rejected'],
  so_pending: ['approved', 'partially_dispatched', 'dispatched', 'partially_invoiced'], so_closed: ['completed', 'fulfilled'],
  po_pending: ['approved', 'partially_fulfilled'], po_closed: ['partially_fulfilled', 'fulfilled'],
  po_products: ['approved', 'partially_fulfilled', 'fulfilled'],
  po_by_supplier: ['approved', 'partially_fulfilled', 'fulfilled'],
};

function reportStatuses(family: string, variant: string) {
  if (family === 'grn' || family === 'gdn') {
    if (variant.includes('_pending')) {
      return family === 'grn' ? ['received'] : ['dispatched'];
    }

    if (variant.endsWith('_products')) {
      return family === 'grn' ? ['received'] : ['dispatched', 'invoiced'];
    }
  }

  return REPORT_STATUSES[variant] ?? STATUS_OPTIONS[family] ?? [];
}

export const INVENTORY_MOVEMENTS = [
  'finished_stock', 'opening_stock', 'stock_movement', 'transfer_detail', 'transfer_summary',
  'qty_transaction', 'stock_sales_purchases', 'stock_product_totals', 'adjustment_detail',
];

export function statementDirections(variant: string, accountRole?: 'customer' | 'supplier') {
  const role = accountRole ?? variant.split('_')[0];

  return { incoming: role !== 'supplier', outgoing: role !== 'customer' };
}

export function reportFilters(engineId: string, presetName?: string, dataset?: Parameters<typeof analyticalPreset>[1]) {
  const pivot = engineId === 'analytical_crosstab' ? analyticalPreset(presetName, dataset) : undefined;
  const variant = pivot?.variant ?? resolveReportVariant(engineId, presetName);
  const source = pivot?.source;
  const productPivot = pivot?.group === 'product' || pivot?.group === 'partyProduct';
  const family = variant.split('_')[0] ?? '';
  const taxSales = variant.startsWith('gst_sales_') || variant.startsWith('wht_sales_');
  const taxBills = variant.startsWith('gst_bills_') || variant.startsWith('wht_bills_');
  const rateList = ['wht_rates', 'gst_rates', 'adt_rates', 'fed_rates'].includes(variant);
  const taxProducts = ['gst_sales_rate', 'gst_sales_lines', 'iris_h1'].includes(variant);
  const sales = engineId === 'sales_register' || taxSales || variant.startsWith('wht_advance_');
  const bills = taxBills || variant.startsWith('wht_deductions_')
    || (engineId === 'purchase_payables' && (family === 'bills' || variant === 'fx_bills_detail'));
  const documents = (sales || bills) && (family !== 'wht' || taxSales || taxBills);
  const assembly = engineId === 'manufacturing_costing';
  const assets = engineId === 'fixed_assets';
  const imports = engineId === 'landed_cost_lc';
  const project = engineId === 'projects_accounting' || variant === 'project_budget_comparative';
  const projectBank = ['project_payments', 'project_receipts', 'project_cash_flow', 'project_cash_summary'].includes(variant);
  const nominal = variant === 'landed_cost' || variant === 'nominal_directory' || variant === 'nominal_activities' || variant === 'assembly_nominals' || variant === 'project_activity';
  const invoiceStatement = variant === 'customer_invoice_statement_detail';
  const includeOpening = variant.startsWith('combined_statement') || (projectBank && variant !== 'project_cash_summary')
    || variant === 'project_activity' || variant === 'bank_grouped';
  const order = engineId === 'order_pipeline';
  const note = engineId === 'fulfillment_notes';
  const serial = engineId === 'serial_trace';
  const inventory = engineId === 'inventory_valuation';
  const warehouseStock = inventory && !['products_list', 'price_list', 'multi_unit_price', 'product_rates'].includes(variant);
  const bank = engineId === 'cash_bank_reconciliation';
  const salesAnalysis = sales && (variant.endsWith('_performance') || variant.endsWith('_field') || variant.endsWith('_recency'));
  const variance = variant.startsWith('customers_variance');
  const workforce = variance || engineId === 'workforce_commissions' || variant === 'sales_customer_performance';
  const sellerCustomer = ['seller_detail', 'seller_coverage', 'commission_by_seller', 'commission_seller_products', 'commission_brands'].includes(variant);
  const ledger = engineId === 'financial_statements' || engineId === 'ledger_activity';
  const scope = REPORT_ENGINES.find(e => e.id === engineId)?.partyScope;
  const balanceSummary = engineId === 'party_statements' && variant.endsWith('_summary');
  const stockRisk = ['shelf_warranty', 'fefo_expiry', 'quarantine_stock'].includes(variant);
  const datedBalance = ['balance_sheet', 'trial_balance'].includes(variant);
  const asOf = stockRisk || (warehouseStock && !INVENTORY_MOVEMENTS.includes(variant)) || family === 'aged' || ['commission_payable', 'commission_changes'].includes(variant) || ['balance_sheet', 'trial_balance', 'stock_valuation', 'bank_balances', 'serial_stock', 'serial_reconciliation', 'stock_quantity'].includes(variant)
    || balanceSummary;

  function partyScope(): ReportEngineDefinition['partyScope'] {
    if (sales || source && ['sales', 'salesOrders', 'receipts', 'salesReceipts'].includes(source)) {
      return 'customer';
    }

    if (imports || bills || source && ['purchases', 'purchaseOrders', 'payments', 'billsPayments', 'billNominals'].includes(source)) {
      return 'supplier';
    }

    if (engineId === 'party_statements' && (family === 'supplier' || family === 'customer')) {
      return family;
    }

    if (sellerCustomer) {
      return 'customer';
    }

    if (order || note) {
      return family === 'po' || family === 'grn' ? 'supplier' : 'customer';
    }

    if (['pdc_customer', 'customer_summary', 'bank_sales_receipts'].includes(variant)) {
      return 'customer';
    }

    if (['pdc_supplier', 'supplier_summary', 'bank_supplier_payments'].includes(variant)) {
      return 'supplier';
    }

    if (bank && family !== 'pdc') {
      return undefined;
    }

    return scope;
  }

  function fieldSource() {
    if (engineId === 'party_statements' && variant.startsWith('combined_')) {
      return 'parties' as const;
    }

    if (inventory || serial || (salesAnalysis && variant.startsWith('sales_product_'))) {
      return 'products' as const;
    }

    if (imports || taxBills || taxSales || pivot || engineId === 'sales_register' || sellerCustomer || engineId === 'receivables_aging' || engineId === 'purchase_payables' ||
      engineId === 'party_statements' || order || note) {
      const type = partyScope();

      if (type === 'supplier' || type === 'customer') {
        return type === 'supplier' ? 'suppliers' as const : 'customers' as const;
      }
    }

    return undefined;
  }

  const detailGroup = ['sales_by_date', 'sales_detail', 'sales_unpaid', 'sales_partial', 'bills_unpaid', 'bills_partial',
    'receipts_register', 'receipts_by_creation', 'receipts_allocations', 'receipts_unallocated', 'payments_register', 'payments_allocations',
    'payments_unallocated', 'aged_debtors_detail', 'aged_creditors_detail',
    'so_rejected', 'so_rejected_detail', 'po_rejected', 'po_rejected_detail',
    'sq_by_date', 'sq_detail', 'so_by_date', 'so_detail', 'po_by_date', 'po_detail',
    'grn_register', 'grn_by_date', 'gdn_register', 'grn_pending', 'gdn_pending',
    'grn_detail', 'gdn_detail', 'grn_pending_detail', 'gdn_pending_detail'].includes(variant);
  const productGroup = detailGroup && ((order || note) && variant.endsWith('_detail') || variant === 'sales_detail');
  const category = salesAnalysis || invoiceStatement || assembly || productPivot || taxProducts || inventory || order || note
    || variant.startsWith('bills_products_') || ['sales_detail', 'sales_party_lines', 'sales_customer_products', 'sales_invoice_lines',
      'sales_products', 'sales_categories', 'sales_batches', 'sales_customer_history'].includes(variant);
  const directory = variant.endsWith('_directory');
  const dates = engineId === 'warranty_claims_rma' || imports || engineId === 'budget_variance' || assembly || assets || (project && variant !== 'project_listing') || variant === 'audit_log' || (workforce && variant !== 'employee_rates') || Boolean(pivot) || warehouseStock || (engineId === 'party_statements' && !directory) || ledger || sales || bank || note || order || serial || asOf ||
    ['purchase_payables', 'receivables_aging', 'tax_compliance', 'wht_compliance'].includes(engineId);

  return {
    variant, pivot, serial, asOf, datedBalance, dates: !rateList && variant !== 'nominal_directory' && dates, workforce, assets, project, nominal, includeOpening,
    fieldSummary: salesAnalysis && variant.endsWith('_field'), assemblyMovement: variant.startsWith('assembly_quantities'), detailGroup, productGroup,
    saleType: ['seller_summary', 'seller_detail'].includes(variant), fieldSource: fieldSource(),
    variance, excludeZero: variance || balanceSummary || variant === 'sales_customer_field',
    combined: engineId === 'party_statements' && family === 'combined',
    partyActivity: engineId === 'party_statements' && variant.endsWith('_activity'),
    includePdc: engineId === 'party_statements' && !directory && !invoiceStatement && variant !== 'customer_outstanding',
    comparative: ['profit_and_loss_comparative', 'recovery_comparative', 'customers_variance_period'].includes(variant),
    sales: variance || sales || variant === 'sq_overbilled' || ['sales', 'salesOrders', 'receipts', 'salesReceipts'].includes(source ?? '') || invoiceStatement || ['customer_outstanding', 'customer_summary', 'customer_activity', 'customer_statement', 'customer_statement_detail',
      'receipts_by_creation', 'recovery_comparative', 'commission_seller_products', 'commission_brands'].includes(variant) || variant.startsWith('receipts_invoice_recovery'),
    bills: imports || bills || ['purchases', 'purchaseOrders', 'payments', 'billsPayments', 'billNominals'].includes(source ?? '') || ['supplier_summary', 'supplier_activity', 'supplier_statement', 'supplier_statement_detail'].includes(variant),
    bank: bank || projectBank || Boolean(source?.startsWith('bank')),
    rateCode: rateList || variant === 'wht_deductions_rate' || variant.startsWith('wht_bills_deductions_'),
    regionCode: rateList, party: partyScope(),
    docType: invoiceStatement || (documents && !variant.endsWith('_recency') && !variant.includes('_deductions_')) || ['sales', 'purchases', 'billNominals'].includes(source ?? ''),
    numbers: !pivot && (documents || order || note || family === 'receipts' || family === 'payments'),
    inventory: category || serial, product: category || serial,
    warehouse: warehouseStock || note || serial,
    businessUnit: (engineId === 'sales_register' && variant !== 'sales_opening') || (ledger && variant !== 'nominal_directory') || family === 'sq' || family === 'so',
    statuses: directory ? ['active', 'inactive'] : reportStatuses(family, variant),
  };
}

export type ReportSort = { key: string; direction: 'asc' | 'desc' };

const compareReportText = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function sortReportRows<T extends Record<string, string | number | null>>(rows: T[], sort?: ReportSort) {
  if (!sort) {
    return rows;
  }

  const direction = sort.direction === 'asc' ? 1 : -1;

  const compare = (a: T, b: T) => {
    const x = a[sort.key];
    const y = b[sort.key];

    if (typeof x === 'number' && typeof y === 'number') {
      return direction * (x - y);
    }

    return direction * compareReportText.compare(String(x ?? ''), String(y ?? ''));
  };

  if (typeof rows[0]?.groupTotal !== 'number') {
    return [...rows].sort(compare);
  }

  const groups: [T, ...T[]][] = [];

  for (const row of rows) {
    const last = groups.at(-1);

    if (last && row.groupTotal === null) {
      last.push(row);
    } else {
      groups.push([row]);
    }
  }

  if (['groupLabel', 'groupTotal', 'pdcIn', 'pdcOut'].includes(sort.key)) {
    return groups.sort(([a], [b]) => compare(a, b)).flat();
  }

  return groups.flatMap(group => {
    const { groupTotal, pdcIn, pdcOut } = group[0];

    return group.sort(compare).map((row, index) => ({
      ...row, groupTotal: index === 0 ? groupTotal : null,
      ...pdcIn === undefined ? {} : { pdcIn: index === 0 ? pdcIn : null },
      ...pdcOut === undefined ? {} : { pdcOut: index === 0 ? pdcOut : null },
    }));
  });
}
