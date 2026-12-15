import { and, asc, eq, inArray } from 'drizzle-orm';
import type { JournalLineInput } from '@tezaccount/accounting-core';
import { businessUnits, projects, type TezAccountTx } from '@tezaccount/db';
import { DomainError } from '../../infra/errors.js';

export async function assertJournalDimensionsTx(tx: TezAccountTx, organizationId: string, lines: JournalLineInput[]) {
  const unitIds = [...new Set(lines.map((line) => line.businessUnitId).filter(Boolean))] as string[];
  const projectIds = [...new Set(lines.map((line) => line.projectId).filter(Boolean))] as string[];

  if (unitIds.length > 0) {
    const validUnits = await tx
      .select({ id: businessUnits.id })
      .from(businessUnits)
      .where(and(eq(businessUnits.organizationId, organizationId), inArray(businessUnits.id, unitIds)));

    if (validUnits.length !== unitIds.length) {
      throw new DomainError('Journal line references an unknown business unit', 400, 'INVALID_BUSINESS_UNIT');
    }
  }

  if (projectIds.length > 0) {
    const validProjects = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.organizationId, organizationId), inArray(projects.id, projectIds)));

    if (validProjects.length !== projectIds.length) {
      throw new DomainError('Journal line references an unknown project', 400, 'INVALID_PROJECT');
    }
  }
}

export async function assertActiveBusinessUnitsTx(
  tx: TezAccountTx,
  organizationId: string,
  unitIds: Array<string | null | undefined>
) {
  const uniqueIds = [...new Set(unitIds.filter((id): id is string => Boolean(id)))];

  if (uniqueIds.length === 0) {
    return;
  }

  const rows = await tx
    .select({ id: businessUnits.id, status: businessUnits.status })
    .from(businessUnits)
    .where(and(eq(businessUnits.organizationId, organizationId), inArray(businessUnits.id, uniqueIds)))
    .orderBy(asc(businessUnits.id))
    .for('share');

  if (rows.length !== uniqueIds.length) {
    throw new DomainError('Business division not found', 400, 'INVALID_BUSINESS_UNIT');
  }

  if (rows.some((row) => row.status !== 'active')) {
    throw new DomainError('Cannot post to an archived business division', 400, 'ARCHIVED_BUSINESS_UNIT');
  }
}
