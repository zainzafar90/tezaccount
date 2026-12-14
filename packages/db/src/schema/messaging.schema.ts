import { bigint, index, integer, jsonb, pgTable, uniqueIndex, uuid, varchar, timestamp } from 'drizzle-orm/pg-core';
import { organizations } from './organization.schema';
import { users } from './rbac.schema';

export const messagingProfiles = pgTable('messaging_profiles', {
  organizationId: uuid('organization_id').primaryKey().references(() => organizations.id),
  version: integer('version').notNull().default(0),
  preferences: jsonb('preferences'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const messageTariffs = pgTable('message_tariffs', {
  id: uuid('id').primaryKey().defaultRandom(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  channel: varchar('channel', { length: 16 }).notNull(),
  version: integer('version').notNull(),
  terms: jsonb('terms').notNull(),
  actorId: uuid('actor_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex('uq_message_tariff').on(t.organizationId, t.channel, t.version)]);

export const messageCredits = pgTable('message_credits', {
  id: uuid('id').primaryKey().defaultRandom(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  channel: varchar('channel', { length: 16 }).notNull(),
  termsVersion: integer('terms_version'),
  reference: varchar('reference', { length: 80 }).notNull(),
  kind: varchar('kind', { length: 16 }).notNull(),
  route: varchar('route', { length: 16 }),
  pack: varchar('pack', { length: 80 }),
  credits: integer('credits').notNull(),
  units: integer('units').notNull(),
  postpaid: integer('postpaid').notNull(),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  date: varchar('date', { length: 10 }).notNull(),
  allowanceMonth: varchar('allowance_month', { length: 7 }),
  expiresOn: varchar('expires_on', { length: 10 }),
  deductions: jsonb('deductions').notNull().$type<{ expiresOn: string; units: number }[]>(),
  actorId: uuid('actor_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [
  uniqueIndex('uq_message_org_id').on(t.organizationId, t.id, t.kind),
  uniqueIndex('uq_message_reference').on(t.organizationId, t.reference),
  uniqueIndex('uq_message_monthly').on(t.organizationId, t.channel, t.allowanceMonth),
  index('idx_message_history').on(t.organizationId, t.channel, t.createdAt, t.id),
]);

export const messageBalances = pgTable('message_balances', {
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  channel: varchar('channel', { length: 16 }).notNull(),
  expiresOn: varchar('expires_on', { length: 10 }).notNull(),
  units: bigint('units', { mode: 'number' }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex('uq_message_balance').on(t.organizationId, t.channel, t.expiresOn)]);

export const messageOutcomes = pgTable('message_outcomes', {
  creditId: uuid('credit_id').primaryKey(),
  organizationId: uuid('organization_id').notNull().references(() => organizations.id),
  kind: varchar('kind', { length: 16 }).notNull().default('hold'),
  resolvedOn: varchar('resolved_on', { length: 10 }).notNull(),
  outcome: varchar('outcome', { length: 12 }).notNull().$type<'delivered' | 'failed'>(),
  actorId: uuid('actor_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
