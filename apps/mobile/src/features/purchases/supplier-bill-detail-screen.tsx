import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { savedData } from '../../core/saved-data';
import { Card } from '../../design/card';
import { DetailsCard, ExpandRow, type FactItem } from '../../design/expand-row';
import { documentStatusLabel, documentStatusTone } from '../../design/document-labels';
import { friendlyDate } from '../../design/friendly-date';
import { CollapsibleJournal } from '../../design/journal-card';
import { formatMajorMoney } from '../../design/money';
import { PageHeader, QueryState, RegisterRow, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { StatusBadge } from '../../design/status-badge';
import { colors, font, space, typeface } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { SharePdf } from '../sharing/share-pdf';
import { billDetails, billLineFacts } from './purchase-detail-facts';
import type { SupplierBillDetail } from './purchase-detail.schemas';
import { useSupplierBillDetail } from './purchases.api';

function BillHeadline({ bill, baseCurrency }: { bill: SupplierBillDetail['bill']; baseCurrency: string }) {
  const docCcy = bill.currencyCode.toUpperCase();
  const isForeign = docCcy !== baseCurrency;
  const open = bill.balanceDue > 0 && bill.status !== 'voided' && bill.status !== 'draft' && bill.docType !== 'VC';
  const dates = [friendlyDate(bill.billDate)];

  if (open && bill.dueDate) {
    dates.push(`Due ${friendlyDate(bill.dueDate)}`);
  }

  const badgeLabel = bill.docType === 'VC' && bill.status !== 'voided' ? 'Credit note' : documentStatusLabel(bill.status);
  const badgeTone = bill.docType === 'VC' && bill.status !== 'voided' ? 'info' : documentStatusTone(bill.status);
  const primaryVal = open
    ? formatMajorMoney(isForeign ? bill.balanceDueTxn : bill.balanceDue, isForeign ? docCcy : baseCurrency)
    : formatMajorMoney(isForeign ? bill.totalTxn : bill.total, isForeign ? docCcy : baseCurrency);

  let caption = 'Bill total';

  if (open) {
    caption = 'Balance due';
  } else if (bill.docType === 'VC') {
    caption = 'Credit note total';
  }

  return (
    <View style={styles.headline} accessible>
      <View style={styles.meta}>
        <StatusBadge label={badgeLabel} tone={badgeTone} />
        <Text style={font.small}>{dates.join(' · ')}</Text>
      </View>
      <Text style={styles.caption}>{caption}</Text>
      <Text style={[styles.amount, bill.status === 'voided' && styles.voided]}>{primaryVal}</Text>
      {isForeign ? (
        <Text style={font.small}>{formatMajorMoney(open ? bill.balanceDue : bill.total, baseCurrency)} at {bill.exchangeRate}</Text>
      ) : null}
    </View>
  );
}

function BillBody({ org, bill, supplier, lines, expenseLines, slices, journalLines }: SupplierBillDetail) {
  const router = useRouter();
  const { session } = useWorkspace();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [divisionsOpen, setDivisionsOpen] = useState(false);
  const access = accessFor(session);
  const baseCurrency = (org?.currency || 'PKR').toUpperCase();
  const divisionFacts: FactItem[] = slices.map((s) => ({
    label: s.unitName,
    value: `${formatMajorMoney(s.remaining, baseCurrency)} left of ${formatMajorMoney(s.original, baseCurrency)}`,
  }));

  const viewSupplier = () => router.push({ pathname: '/supplier-detail', params: { supplierId: supplier.id } });

  return (
    <>
      <Card>
        <BillHeadline bill={bill} baseCurrency={baseCurrency} />
        <RegisterRow
          title={supplier.name}
          detail={supplier.phone}
          onPress={access.suppliers && access.cost && supplier.id ? viewSupplier : undefined}
        />
      </Card>
      <SharePdf kind="supplier-bill" id={bill.id} label="Share PDF" size="md" />
      {lines.length > 0 ? (
        <Card>
          <SectionTitle title="Items" detail={`${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`} />
          {lines.map((line, idx) => {
            const key = `p-${idx}`;

            return (
              <ExpandRow
                key={key}
                title={line.productName}
                detail={`${line.qty} × ${formatMajorMoney(line.unitCost, baseCurrency)}`}
                amount={formatMajorMoney(line.lineTotal, baseCurrency)}
                facts={billLineFacts(line)}
                expanded={openKey === key}
                onToggle={() => setOpenKey((prev) => (prev === key ? null : key))}
              />
            );
          })}
        </Card>
      ) : null}
      {expenseLines.length > 0 ? (
        <Card>
          <SectionTitle title="Expenses & freight" detail={`${expenseLines.length} ${expenseLines.length === 1 ? 'line' : 'lines'}`} />
          {expenseLines.map((exp, idx) => {
            const key = `e-${idx}`;
            const facts: FactItem[] = exp.accountCode ? [{ label: 'Account code', value: exp.accountCode }] : [];

            if (exp.tax > 0) {
              facts.push({ label: 'Tax', value: formatMajorMoney(exp.tax, baseCurrency) });
            }

            return (
              <ExpandRow
                key={key}
                title={exp.accountName}
                detail={exp.description || undefined}
                amount={formatMajorMoney(exp.amount + exp.tax, baseCurrency)}
                facts={facts}
                expanded={openKey === key}
                onToggle={() => setOpenKey((prev) => (prev === key ? null : key))}
              />
            );
          })}
        </Card>
      ) : null}
      {lines.length === 0 && expenseLines.length === 0 ? <Card><ScreenState title="No product or expense lines" /></Card> : null}
      <Card>
        {bill.tax > 0 ? <RegisterRow title="Subtotal" amount={formatMajorMoney(bill.subtotal, baseCurrency)} /> : null}
        {bill.tax > 0 ? <RegisterRow title="Tax" amount={formatMajorMoney(bill.tax, baseCurrency)} /> : null}
        <RegisterRow title="Total" amount={formatMajorMoney(bill.total, baseCurrency)} strong />
        {bill.paid > 0 ? <RegisterRow title="Paid" amount={formatMajorMoney(bill.paid, baseCurrency)} /> : null}
        {bill.credited > 0 ? <RegisterRow title="Credited" amount={formatMajorMoney(bill.credited, baseCurrency)} /> : null}
        {slices.length > 1 ? (
          <ExpandRow
            title="Divisions"
            caption={`${slices.length} units`}
            facts={divisionFacts}
            expanded={divisionsOpen}
            onToggle={() => setDivisionsOpen((v) => !v)}
          />
        ) : null}
      </Card>
      <DetailsCard rows={billDetails(bill, baseCurrency)} notes={bill.notes} />
      {journalLines.length > 0 ? <CollapsibleJournal lines={journalLines} currency={baseCurrency} /> : null}
    </>
  );
}

export function SupplierBillDetailScreen() {
  const { online } = useWorkspace();
  const { billId } = useLocalSearchParams<{ billId?: string }>();
  const validId = z.string().uuid().safeParse(billId).data;
  const query = useSupplierBillDetail(validId ?? '');
  const detail = savedData(query.data, query.error);

  const refresh = () => void query.refetch();

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}><PageHeader title={detail?.bill.billNumber ?? 'Supplier Bill'} back /></View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={online && validId ? <RefreshControl refreshing={query.isRefetching} onRefresh={refresh} tintColor={colors.accent} /> : undefined}
      >
        {!validId ? <ScreenState title="Bill unavailable" detail="Choose a Supplier Bill from the list." /> : null}
        {validId ? <QueryState offline={!online} cached={Boolean(detail)} busy={query.isPending} error={query.error} retry={refresh} /> : null}
        {detail ? <BillBody {...detail} /> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  headline: { padding: space.lg, gap: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  caption: { ...typeface.regular, fontSize: 13, color: colors.subtle },
  amount: { ...font.total },
  voided: { color: colors.muted, textDecorationLine: 'line-through' },
});
