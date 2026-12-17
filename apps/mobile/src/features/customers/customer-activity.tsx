import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Card } from '../../design/card';
import { documentStatusLabel, paymentModeLabel } from '../../design/document-labels';
import { ExpandRow, type FactItem } from '../../design/expand-row';
import { friendlyDate } from '../../design/friendly-date';
import { formatMajorRupees, formatRupees, readMinor } from '../../design/money';
import { RegisterRow, SectionTitle } from '../../design/register';
import { colors, font, space, typeface } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import type { CustomerDetail } from './customer-register';

const RECENT = 5;

function ViewAll({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={12} onPress={onPress}>
      <Text style={styles.link}>View all</Text>
    </Pressable>
  );
}

function claimFacts(claim: NonNullable<CustomerDetail['claims']>[number]): FactItem[] {
  const facts: FactItem[] = [
    { label: 'Division', value: claim.businessUnitName },
    { label: 'Resolution', value: documentStatusLabel(claim.resolution) },
  ];

  if (claim.reason.trim()) {
    facts.push({ label: 'Reason', value: claim.reason.trim() });
  }

  for (const clearing of claim.interUnitClearings) {
    facts.push({
      label: `${clearing.fromUnitName} → ${clearing.toUnitName}`,
      value: formatMajorRupees(clearing.amount),
    });
  }

  return facts;
}

export function CustomerActivity({ customer }: { customer: CustomerDetail }) {
  const router = useRouter();
  const [openClaimId, setOpenClaimId] = useState<string | null>(null);
  const { session } = useWorkspace();
  const access = accessFor(session);
  const invoices = customer.invoices.slice(-RECENT).reverse();
  const receipts = customer.receipts.slice(0, RECENT);
  const allClaims = customer.claims ?? [];
  const claims = allClaims.slice(0, RECENT);
  const claimsDetail = allClaims.length > RECENT ? `${claims.length} of ${allClaims.length}` : `${allClaims.length}`;

  const showAll = (tab: 'invoices' | 'receipts') => {
    router.push({ pathname: '/invoices', params: { tab, customerId: customer.id } });
  };

  return (
    <>
      {access.invoices ? (
        <Card>
          <SectionTitle title="Sales invoices">
            {customer.invoices.length > RECENT ? <ViewAll label="View all invoices" onPress={() => showAll('invoices')} /> : null}
          </SectionTitle>
          {invoices.map((invoice) => {
            const due = readMinor(invoice.balanceDue, invoice.balanceDueMinor);

            return (
              <RegisterRow
                key={invoice.id}
                title={invoice.invoiceNumber}
                detail={friendlyDate(invoice.invoiceDate)}
                amount={formatRupees(readMinor(invoice.total, invoice.totalMinor))}
                badge={due > 0n ? { label: `${formatRupees(due)} due`, tone: 'warn' } : { label: 'Paid', tone: 'ok' }}
                onPress={() => router.push({ pathname: '/invoice-detail', params: { invoiceId: invoice.id } })}
              />
            );
          })}
          {!invoices.length ? <Text style={styles.empty}>No sales invoices yet</Text> : null}
        </Card>
      ) : null}
      {access.receipts ? (
        <Card>
          <SectionTitle title="Receipts">
            {customer.receipts.length > RECENT ? <ViewAll label="View all receipts" onPress={() => showAll('receipts')} /> : null}
          </SectionTitle>
          {receipts.map((receipt) => (
            <RegisterRow
              key={receipt.id}
              title={receipt.voucherNo}
              detail={`${paymentModeLabel(receipt.paymentMode)} · ${friendlyDate(receipt.paymentDate)}`}
              amount={formatRupees(readMinor(receipt.totalSettled, receipt.totalSettledMinor))}
              onPress={() => router.push({ pathname: '/receipt-detail', params: { receiptId: receipt.id } })}
            />
          ))}
          {!receipts.length ? <Text style={styles.empty}>No receipts yet</Text> : null}
        </Card>
      ) : null}
      {claims.length > 0 ? (
        <Card>
          <SectionTitle title="Warranty claims" detail={claimsDetail} />
          {claims.map((claim) => (
            <ExpandRow
              key={claim.id}
              title={claim.claimNumber}
              detail={`${claim.productName} · ${friendlyDate(claim.claimDate)}`}
              amount={claim.approvedAmount > 0 ? formatMajorRupees(claim.approvedAmount) : undefined}
              badge={claim.approvedAmount > 0 ? undefined : { label: documentStatusLabel(claim.resolution), tone: 'neutral' }}
              facts={claimFacts(claim)}
              expanded={openClaimId === claim.id}
              onToggle={() => setOpenClaimId((prev) => (prev === claim.id ? null : claim.id))}
            />
          ))}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 13, ...typeface.medium, color: colors.accentText },
  empty: { ...font.small, paddingHorizontal: space.lg, paddingVertical: space.md },
});
