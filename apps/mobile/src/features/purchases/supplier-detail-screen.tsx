import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { savedData } from '../../core/saved-data';
import { Button } from '../../design/button';
import { Card } from '../../design/card';
import { ExpandRow, type FactItem } from '../../design/expand-row';
import { formatMajorMoney } from '../../design/money';
import { PageHeader, QueryState, RegisterRow } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { Segments } from '../../design/segments';
import { StatementEntriesCard } from '../../design/statement-ledger';
import { STATEMENT_PERIODS, statementDateRange, type StatementPeriod } from '../../design/statement-period';
import { colors, font, space, typeface } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { SharePdf } from '../sharing/share-pdf';
import { useSupplierStatement } from './purchases.api';

function supplierBalanceLabel(balance: number) {
  if (balance === 0) {
    return { label: 'Settled', style: styles.settled };
  }

  return balance > 0
    ? { label: 'You owe', style: styles.owed }
    : { label: 'Supplier credit', style: styles.credit };
}

export function SupplierDetailScreen() {
  const router = useRouter();
  const { session, online } = useWorkspace();
  const access = accessFor(session);
  const { supplierId } = useLocalSearchParams<{ supplierId?: string }>();
  const validId = z.string().uuid().safeParse(supplierId).data;
  const [period, setPeriod] = useState<StatementPeriod>('This month');
  const [openSummary, setOpenSummary] = useState<'units' | 'ccy' | null>(null);
  const range = useMemo(() => statementDateRange(period), [period]);
  const query = useSupplierStatement(validId ?? '', range, true);
  const data = savedData(query.data, query.error);
  const baseCurrency = (data?.org?.currency || 'PKR').toUpperCase();
  const balanceInfo = supplierBalanceLabel(data?.closingBalance ?? 0);
  const units = !range.toDate && data ? data.openByUnit : [];
  const unitFacts: FactItem[] = units.map((u) => ({ label: u.unitName, value: formatMajorMoney(u.remaining, baseCurrency) }));
  const showCcy = Boolean(!range.toDate && data?.openByCurrency.some((c) => c.currencyCode.toUpperCase() !== baseCurrency));
  const ccyFacts: FactItem[] = showCcy && data
    ? data.openByCurrency.map((c) => ({
        label: c.currencyCode.toUpperCase(),
        value: c.currencyCode.toUpperCase() !== baseCurrency
          ? `${formatMajorMoney(c.remainingTxn, c.currencyCode)} · ${formatMajorMoney(c.remainingBase, baseCurrency)}`
          : formatMajorMoney(c.remainingTxn, c.currencyCode),
      }))
    : [];

  const refresh = () => void query.refetch();
  const openTab = (tab: 'bills' | 'payments') => router.push({ pathname: '/purchases', params: { supplierId: validId, tab } });

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}>
        <PageHeader title="Supplier" back>
          {validId ? (
            <SharePdf kind="supplier-statement" id={validId} query={{ ...range, detailed: true }} label="Share Statement PDF" compact />
          ) : null}
        </PageHeader>
      </View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={online && validId ? <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
      >
        <Segments
          options={STATEMENT_PERIODS}
          value={period}
          onChange={(next) => setPeriod(next as StatementPeriod)}
        />
        {!validId ? <ScreenState title="Supplier not found" detail="Choose a supplier from the list." /> : null}
        {validId ? (
          <QueryState offline={!online} cached={Boolean(data)} busy={query.isPending} error={query.error} retry={refresh} />
        ) : null}
        {data ? (
          <>
            <Card>
              <View style={styles.summary} accessible>
                <Text style={font.title}>{data.supplier.name}</Text>
                <Text style={styles.subtle}>{[data.supplier.accountNumber, data.supplier.phone].filter(Boolean).join(' · ')}</Text>
                <Text style={[styles.subtle, styles.gap]}>{balanceInfo.label}</Text>
                <Text style={[styles.balance, balanceInfo.style]}>
                  {formatMajorMoney(Math.abs(data.closingBalance), baseCurrency)}
                </Text>
              </View>
              <RegisterRow title="Opening" amount={formatMajorMoney(data.broughtForward, baseCurrency)} />
              <RegisterRow title="Bills" amount={formatMajorMoney(data.totalCredit, baseCurrency)} />
              <RegisterRow title="Paid" amount={formatMajorMoney(data.totalDebit, baseCurrency)} tone="positive" />
              {units.length > 0 ? (
                <ExpandRow
                  title="By division"
                  caption={`${units.length} ${units.length === 1 ? 'unit' : 'units'}`}
                  facts={unitFacts}
                  expanded={openSummary === 'units'}
                  onToggle={() => setOpenSummary((prev) => (prev === 'units' ? null : 'units'))}
                />
              ) : null}
              {ccyFacts.length > 0 ? (
                <ExpandRow
                  title="By currency"
                  caption={`${ccyFacts.length} ${ccyFacts.length === 1 ? 'currency' : 'currencies'}`}
                  facts={ccyFacts}
                  expanded={openSummary === 'ccy'}
                  onToggle={() => setOpenSummary((prev) => (prev === 'ccy' ? null : 'ccy'))}
                />
              ) : null}
              {access.bills || access.payments ? (
                <View style={styles.actions}>
                  {access.bills ? <Button tone="secondary" icon="document-text-outline" label="Bills" style={styles.grow} onPress={() => openTab('bills')} /> : null}
                  {access.payments ? <Button tone="secondary" icon="cash-outline" label="Payments" style={styles.grow} onPress={() => openTab('payments')} /> : null}
                </View>
              ) : null}
            </Card>
            <StatementEntriesCard
              party="supplier"
              fromDate={range.fromDate}
              broughtForward={data.broughtForward}
              rows={data.rows}
              baseCurrency={baseCurrency}
            />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  summary: { padding: space.lg, gap: 2 },
  subtle: { ...typeface.regular, fontSize: 13, lineHeight: 18, color: colors.subtle },
  gap: { marginTop: space.md },
  balance: { fontSize: 22, lineHeight: 28, ...typeface.medium, fontVariant: ['tabular-nums'] },
  owed: { color: colors.text },
  credit: { color: colors.accentText },
  settled: { color: colors.muted },
  actions: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  grow: { flex: 1 },
});
