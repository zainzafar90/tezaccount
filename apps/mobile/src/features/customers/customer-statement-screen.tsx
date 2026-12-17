import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { savedData } from '../../core/saved-data';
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
import { useWorkspace } from '../auth/workspace-context';
import { SharePdf } from '../sharing/share-pdf';
import { useCustomerStatement } from './customer.api';

export function CustomerStatementScreen() {
  const { online } = useWorkspace();
  const { customerId } = useLocalSearchParams<{ customerId?: string }>();
  const validId = z.string().uuid().safeParse(customerId).data;
  const [period, setPeriod] = useState<StatementPeriod>('This month');
  const [unitsOpen, setUnitsOpen] = useState(false);
  const range = useMemo(() => statementDateRange(period), [period]);
  const query = useCustomerStatement(validId ?? '', range, true);
  const data = savedData(query.data, query.error);
  const baseCurrency = (data?.org?.currency || 'PKR').toUpperCase();
  const units = !range.toDate && data ? data.openByUnit : [];
  const unitFacts: FactItem[] = units.map((u) => ({ label: u.unitName, value: formatMajorMoney(u.remaining, baseCurrency) }));

  const refresh = () => void query.refetch();

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}>
        <PageHeader title="Ledger" back>
          {validId ? (
            <SharePdf kind="statement" id={validId} query={{ ...range, detailed: true }} label="Share Ledger PDF" compact />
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
        {!validId ? <ScreenState title="Customer not found" detail="Choose a customer from the list." /> : null}
        {validId ? (
          <QueryState offline={!online} cached={Boolean(data)} busy={query.isPending} error={query.error} retry={refresh} />
        ) : null}
        {data ? (
          <>
            <Card>
              <View style={styles.summary} accessible>
                <Text style={font.title}>{data.customer.name}</Text>
                <Text style={styles.subtle}>{[data.customer.accountNumber, data.customer.phone].filter(Boolean).join(' · ')}</Text>
                <Text style={[styles.subtle, styles.gap]}>Closing balance</Text>
                <Text style={[styles.balance, data.closingBalance > 0 && styles.due, data.closingBalance < 0 && styles.credit]}>
                  {formatMajorMoney(data.closingBalance, baseCurrency)}
                </Text>
              </View>
              <RegisterRow title="Opening" amount={formatMajorMoney(data.broughtForward, baseCurrency)} />
              <RegisterRow title="Billed" amount={formatMajorMoney(data.totalDebit, baseCurrency)} />
              <RegisterRow title="Received" amount={formatMajorMoney(data.totalCredit, baseCurrency)} tone="positive" />
              {units.length > 0 ? (
                <ExpandRow
                  title="By division"
                  caption={`${units.length} ${units.length === 1 ? 'unit' : 'units'}`}
                  facts={unitFacts}
                  expanded={unitsOpen}
                  onToggle={() => setUnitsOpen((v) => !v)}
                />
              ) : null}
            </Card>
            <StatementEntriesCard
              party="customer"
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
  balance: { fontSize: 22, lineHeight: 28, ...typeface.medium, fontVariant: ['tabular-nums'], color: colors.text },
  due: { color: colors.accentText },
  credit: { color: colors.credit },
});
