import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Card } from '../../design/card';
import { paymentModeLabel } from '../../design/document-labels';
import { friendlyDate } from '../../design/friendly-date';
import { formatRupees, readMinor } from '../../design/money';
import { RegisterRow, SectionTitle } from '../../design/register';
import { colors, font, space, typeface } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { SharePdf } from '../sharing/share-pdf';
import type { CustomerDetail } from './customer-register';

const RECENT = 5;

function ViewAll({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={12} onPress={onPress}>
      <Text style={styles.link}>View all</Text>
    </Pressable>
  );
}

export function CustomerActivity({ customer }: { customer: CustomerDetail }) {
  const router = useRouter();
  const { session } = useWorkspace();
  const access = accessFor(session);
  const invoices = customer.invoices.slice(-RECENT).reverse();
  const receipts = customer.receipts.slice(0, RECENT);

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
              trailing={<SharePdf kind="receipt" id={receipt.id} label={`Share Receipt ${receipt.voucherNo}`} compact />}
            />
          ))}
          {!receipts.length ? <Text style={styles.empty}>No receipts yet</Text> : null}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 13, ...typeface.medium, color: colors.accentText },
  empty: { ...font.small, paddingHorizontal: space.lg, paddingVertical: space.md },
});
