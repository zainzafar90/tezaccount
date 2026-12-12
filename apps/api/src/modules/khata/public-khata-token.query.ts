import { and, eq } from 'drizzle-orm';
import { customers, organizations, type TezAccountDb } from '@tezaccount/db';

export async function resolvePublicKhataToken(adminDb: TezAccountDb, token: string) {
  const [match] = await adminDb
    .select({ organizationId: customers.organizationId, customerId: customers.id })
    .from(customers)
    .innerJoin(organizations, eq(organizations.id, customers.organizationId))
    .where(and(
      eq(customers.liveKhataToken, token),
      eq(customers.portalEnabled, true),
      eq(customers.status, 'active'),
      eq(organizations.migrationHold, false)
    ))
    .limit(1);

  return match;
}
