import { and, eq, inArray } from 'drizzle-orm';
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
