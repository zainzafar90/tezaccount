import { and, asc, eq } from 'drizzle-orm';
import { accountSections, accounts, withTenantTx, type TezAccountDb } from '@tezaccount/db';
import { minorToNumber } from '@tezaccount/shared';
import { todayIsoDate } from '../../infra/tenant-context.js';
import { canActorViewBankDetails, isCostHiddenForActorTx, type CostActorContext } from '../pdf/pdf-access.helper.js';
import { queryAccountBalancesMapTx, queryMaskedAccountBalancesMapTx } from './account-balances.query.js';

export async function listChartOfAccounts(
  db: TezAccountDb,
  organizationId: string,
  actor?: CostActorContext
) {
  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const [sectionRows, accountRows, hideCostPolicy] = await Promise.all([
        tx.select().from(accountSections).where(eq(accountSections.organizationId, organizationId)).orderBy(asc(accountSections.code)),
        tx.select().from(accounts).where(eq(accounts.organizationId, organizationId)).orderBy(asc(accounts.code)),
        actor
          ? isCostHiddenForActorTx(tx, organizationId, actor.actorId, actor.actorRole, actor.permissions)
          : Promise.resolve(false),
      ]);
      const hideCost = Boolean(actor?.hideCostAndMargin || hideCostPolicy);
      const canViewBanks = canActorViewBankDetails(actor);
      const codeByAcctId = new Map(accountRows.map((a) => [a.id, a.code]));
      const balanceMap = hideCost
        ? await queryMaskedAccountBalancesMapTx(tx, organizationId, codeByAcctId)
        : await queryAccountBalancesMapTx(tx, organizationId);

      const sectionById = new Map(sectionRows.map((s) => [s.id, s]));
      const mapped = accountRows.map((a) => {
        const hideBank = a.isBankOrCash && !canViewBanks;
        const stats = hideBank ? { balanceMinor: 0n, lineCount: 0 } : (balanceMap.get(a.id) ?? { balanceMinor: 0n, lineCount: 0 });
        const section = sectionById.get(a.sectionId);

        return {
          id: a.id, code: a.code, name: a.name, description: a.description ?? '',
          category: a.category, sectionId: a.sectionId, sectionCode: section?.code ?? '',
          sectionName: section?.name ?? '', currencyCode: a.currencyCode,
          isBankOrCash: a.isBankOrCash, isControlAccount: a.isControlAccount,
          allowPaymentReceipt: a.allowPaymentReceipt, allowOverdraft: a.allowOverdraft,
          bankName: hideBank ? null : (a.bankName ?? null),
          bankAccountNo: hideBank ? null : (a.bankAccountNo ?? null),
          iban: hideBank ? null : (a.iban ?? null),
          isSystemAccount: a.isSystemAccount, status: a.status,
          balanceMinor: stats.balanceMinor.toString(), balance: minorToNumber(stats.balanceMinor),
          lineCount: stats.lineCount,
        };
      });

      return {
        today: todayIsoDate(),
        sections: sectionRows.map((s) => ({ id: s.id, code: s.code, name: s.name, category: s.category })),
        accounts: mapped,
        summary: {
          totalAccounts: mapped.length,
          activeAccounts: mapped.filter((a) => a.status === 'active').length,
          bankAndCashCount: mapped.filter((a) => a.isBankOrCash && a.status === 'active').length,
        },
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}

export async function listActiveBankAccounts(
  db: TezAccountDb,
  organizationId: string,
  actor?: CostActorContext,
  includeFinancialDetails = true
) {
  return withTenantTx(
    db,
    organizationId,
    async (tx) => {
      const [allAccts, sectionRows, hideCost] = await Promise.all([
        tx.select().from(accounts).where(eq(accounts.organizationId, organizationId)).orderBy(asc(accounts.code)),
        tx.select().from(accountSections).where(and(eq(accountSections.organizationId, organizationId), eq(accountSections.code, '2309'))).limit(1),
        includeFinancialDetails && actor
          ? isCostHiddenForActorTx(tx, organizationId, actor.actorId, actor.actorRole, actor.permissions, actor.hideCostAndMargin)
          : Promise.resolve(false),
      ]);
      const bankRows = allAccts.filter((a) => a.isBankOrCash && a.allowPaymentReceipt && a.status === 'active');
      const ids = bankRows.map((b) => b.id);
      let balanceMap = new Map<string, { balanceMinor: bigint; lineCount: number }>();

      if (includeFinancialDetails && ids.length > 0) {
        balanceMap = hideCost
          ? await queryMaskedAccountBalancesMapTx(tx, organizationId, new Map(allAccts.map((a) => [a.id, a.code])))
          : await queryAccountBalancesMapTx(tx, organizationId, ids);
      }

      return {
        today: todayIsoDate(),
        bankSectionId: sectionRows[0]?.id ?? null,
        accounts: bankRows.map((a) => {
          const bal = includeFinancialDetails ? (balanceMap.get(a.id)?.balanceMinor ?? 0n) : 0n;

          return {
            id: a.id, code: a.code, name: a.name, sectionId: a.sectionId,
            allowPaymentReceipt: a.allowPaymentReceipt, allowOverdraft: a.allowOverdraft,
            bankName: includeFinancialDetails ? (a.bankName ?? null) : null,
            bankAccountNo: includeFinancialDetails ? (a.bankAccountNo ?? null) : null,
            iban: includeFinancialDetails ? (a.iban ?? null) : null,
            isSystemAccount: a.isSystemAccount, balanceMinor: bal.toString(), balance: minorToNumber(bal),
          };
        }),
      };
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' }
  );
}
