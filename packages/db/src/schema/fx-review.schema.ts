import type { FxPartyPreview, FxPartySelection } from '@tezaccount/shared';
import { sql } from 'drizzle-orm';
import { jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { organizations } from './organization.schema';
import { users } from './rbac.schema';

export const fxReviewRequests = pgTable(
  'fx_review_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id').notNull().references(() => organizations.id, { onDelete: 'cascade' }),
    status: varchar('status', { length: 12 }).$type<'pending' | 'posted' | 'rejected'>().notNull().default('pending'),
    requestedBy: uuid('requested_by').notNull().references(() => users.id),
    requestedAt: timestamp('requested_at', { withTimezone: true }).defaultNow().notNull(),
    fingerprint: varchar('fingerprint', { length: 64 }).notNull(),
    selection: jsonb('selection').$type<FxPartySelection>().notNull(),
    preview: jsonb('preview').$type<FxPartyPreview>().notNull(),
    decidedBy: uuid('decided_by').references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    reason: text('reason'),
    vouchers: jsonb('vouchers'),
  },
  t => [
    uniqueIndex('uq_fx_review_pending').on(t.organizationId, t.fingerprint).where(sql`status = 'pending'`),
  ]
);
