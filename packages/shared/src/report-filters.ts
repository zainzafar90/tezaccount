import { analyticalPreset } from './analytical-presets.js';
import { PDC_STATUSES } from './enums.js';
import { REPORT_ENGINES, resolveReportVariant, type ReportEngineDefinition } from './report-query.js';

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
  const scope = REPORT_ENGINES.find((e) => e.id === engineId)?.partyScope;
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
      'sales_products', 'sales_categories', 'sales_families', 'sales_batches', 'sales_customer_history'].includes(variant);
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
