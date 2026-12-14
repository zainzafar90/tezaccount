import { bigint, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { BillingPolicy, BillingState, BillingTerms } from '@tezaccount/shared';
import { organizations } from './organization.schema';
import { users } from './rbac.schema';
import { salesInvoiceLines, salesOrders } from './sales.schema';

export const quotationPolicies = pgTable('quotation_policies', {
  organizationId: uuid('organization_id').primaryKey().references(() => organizations.id, { onDelete: 'cascade' }),
  policy: jsonb('policy').$type<BillingPolicy>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const quotationBillingRequests = pgTable('quotation_billing_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  quoteId: uuid('quote_id').notNull().references(() => salesOrders.id),
  quoteVersion: integer('quote_version').notNull(),
  policy: jsonb('policy').$type<BillingPolicy>().notNull(),
  original: jsonb('original').$type<BillingTerms[]>().notNull(),
  terms: jsonb('terms').$type<BillingTerms[]>().notNull(),
  outcome: text('outcome').$type<'within' | 'warning' | 'approval'>().notNull(),
  state: text('state').$type<BillingState>().notNull(),
  reason: text('reason').notNull(),
  requester: uuid('requester').notNull().references(() => users.id),
  reviewer: uuid('reviewer').references(() => users.id),
  appliedBy: uuid('applied_by').references(() => users.id),
  orderId: uuid('order_id').references(() => salesOrders.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  uniqueIndex('uq_qbr_org').on(t.organizationId, t.id),
  uniqueIndex('uq_qbr_order').on(t.organizationId, t.orderId),
  index('idx_qbr_quote').on(t.organizationId, t.quoteId, t.quoteVersion),
]);

export const quotationBillings = pgTable('quotation_billings', {
  invoiceLineId: uuid('invoice_line_id').primaryKey().references(() => salesInvoiceLines.id),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  quoteId: uuid('quote_id').notNull().references(() => salesOrders.id),
  quoteLineId: uuid('quote_line_id').notNull(),
  orderLineId: uuid('order_line_id'),
  requestId: uuid('request_id').references(() => quotationBillingRequests.id),
  quotedQty: numeric('quoted_qty', { precision: 18, scale: 4 }).notNull(),
  quotedUnitPriceMinor: bigint('quoted_unit_price_minor', { mode: 'bigint' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [index('idx_qb_quote').on(t.organizationId, t.quoteId, t.quoteLineId)]);
