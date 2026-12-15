import { convertTxnToBaseMinor } from '@tezaccount/accounting-core';
import type { accounts, TezAccountTx } from '@tezaccount/db';
import { toMinor, type CreateAccountInput } from '@tezaccount/shared';
import { resolveTenantDefaultsTx, todayIsoDate } from '../../infra/tenant-context.js';
import { resolveEffectiveExchangeRateTx, resolveOrgBaseCurrencyTx } from '../fx/fx-context.helper.js';
import { postJournalInTx } from './journal-writer.js';
import { NOMINAL_CODES } from './nominal-codes.js';

export async function postAccountOpeningBalanceTx(
  tx: TezAccountTx,
  params: {
    organizationId: string;
    actorId?: string;
    account: typeof accounts.$inferSelect;
    sectionCategory: string;
    openingBalanceMajor: NonNullable<CreateAccountInput['openingBalanceMajor']>;
    openingDate?: CreateAccountInput['openingDate'];
    openingExchangeRate?: CreateAccountInput['openingExchangeRate'];
  }
) {
  const { account } = params;
  const [defaults, baseCtx] = await Promise.all([
    resolveTenantDefaultsTx(tx, params.organizationId),
    resolveOrgBaseCurrencyTx(tx, params.organizationId),
  ]);
  const openingDate = params.openingDate ?? todayIsoDate();
  const isForeign = account.currencyCode !== baseCtx.baseCurrency;
  const fx = isForeign
    ? await resolveEffectiveExchangeRateTx(tx, { organizationId: params.organizationId, currencyCode: account.currencyCode, asOfDate: openingDate, explicitRate: params.openingExchangeRate })
    : null;
  const txnDigits = fx ? fx.foreignDigits : baseCtx.baseDigits;
  const openingTxn = toMinor(params.openingBalanceMajor, txnDigits);

  if (openingTxn !== 0n) {
    const isDebitNormal = params.sectionCategory === 'asset' || params.sectionCategory === 'expense';
    const absTxn = openingTxn < 0n ? -openingTxn : openingTxn;
    const absBase = fx ? convertTxnToBaseMinor(absTxn, fx.rateStr, fx.foreignDigits, baseCtx.baseDigits) : absTxn;
    const postDebit = (isDebitNormal && openingTxn > 0n) || (!isDebitNormal && openingTxn < 0n);

    await postJournalInTx(tx, {
      organizationId: params.organizationId, branchId: defaults.branchId, actorId: params.actorId,
      voucherType: 'JN', entryDate: openingDate, reference: `OB-${account.code}`,
      memo: `Opening balance for ${account.code} · ${account.name}`,
      lines: [
        {
          accountCode: account.code, currencyCode: account.currencyCode, exchangeRate: fx?.rateStr,
          debitTxnMinor: postDebit ? absTxn : 0n, creditTxnMinor: postDebit ? 0n : absTxn,
          debitBaseMinor: postDebit ? absBase : 0n, creditBaseMinor: postDebit ? 0n : absBase,
        },
        { accountCode: NOMINAL_CODES.GENERAL_RESERVES, currencyCode: baseCtx.baseCurrency, debitBaseMinor: postDebit ? 0n : absBase, creditBaseMinor: postDebit ? absBase : 0n },
      ],
    });
  }
}
