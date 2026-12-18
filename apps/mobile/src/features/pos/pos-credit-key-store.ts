import { deleteJsonFile, readJsonFile, writeJsonFile } from '../../core/json-file-store';
import { pendingCreditSchema, type PendingCreditSubmission } from './pos-credit-idempotency';

function pendingFile(organizationId: string): string {
  return `pos-credit-pending-${organizationId}.json`;
}

export function readPendingCredit(organizationId: string): PendingCreditSubmission | null {
  const stored = readJsonFile(pendingFile(organizationId), pendingCreditSchema);

  return stored.status === 'ok' ? stored.value : null;
}

export function savePendingCredit(organizationId: string, submission: PendingCreditSubmission): void {
  writeJsonFile(pendingFile(organizationId), submission);
}

export function clearPendingCredit(organizationId: string): void {
  deleteJsonFile(pendingFile(organizationId));
}
