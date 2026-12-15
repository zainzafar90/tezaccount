import { minorStringToBigInt } from '@tezaccount/shared';
import { useLocalSearchParams } from 'expo-router';
import { useReducer, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { isAccessFailure, userMessage } from '../../core/api-error';
import { businessDate } from '../../core/business-date';
import { Button } from '../../design/button';
import { Card } from '../../design/card';
import { friendlyDate } from '../../design/friendly-date';
import { formatRupees } from '../../design/money';
import { PageHeader, QueryState, RegisterRow, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { Notice, ScreenState } from '../../design/screen-state';
import { font, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { CartLineRow } from '../pos/cart-line-row';
import { cartReducer } from '../pos/pos-cart';
import { BillingAmount } from './billing-amount';
import { billingAmount, invoicePayload, invoicePreview } from './billing-payload';
import type { CustomerChoice } from './billing-responses';
import { postInvoice, useCustomerChoices, useInvoicePreview } from './billing.api';
import { InvoiceCustomers, InvoiceProducts } from './invoice-pickers';
import { useBillingPost } from './use-billing-post';

type Picker = 'customer' | 'products' | null;

export function NewInvoiceScreen() {
  const { session } = useWorkspace();
  const { customerId } = useLocalSearchParams<{ customerId?: string }>();
  const access = accessFor(session);
  const initialId = z.uuid().safeParse(customerId).data;

  if (!access.newInvoice) {
    return null;
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}><PageHeader title="New Sales Invoice" back /></View>
      <InvoiceEditor initialId={initialId} allowPayment={access.receive} />
    </Screen>
  );
}

function InvoiceEditor({ initialId, allowPayment }: { initialId?: string; allowPayment: boolean }) {
  const { online } = useWorkspace();
  const [date] = useState(() => businessDate());
  const [selected, setSelected] = useState<CustomerChoice>();
  const [picker, setPicker] = useState<Picker>(initialId ? null : 'customer');
  const [lines, dispatch] = useReducer(cartReducer, []);
  const [cash, setCash] = useState('');
  const initial = useCustomerChoices('', initialId, Boolean(initialId && !selected));
  const save = useBillingPost('invoice', postInvoice);
  const customer = selected ?? initial.data?.pages[0]?.items.find((row) => row.id === initialId && row.status === 'active');
  const draft = customer && lines.length && !picker ? invoicePreview(customer.id, date, lines) : null;
  const preview = useInvoicePreview(draft);
  const quote = preview.error ? undefined : preview.data;
  const total = quote ? minorStringToBigInt(quote.totalMinor) : 0n;
  const received = allowPayment && cash.trim() ? billingAmount(cash) : 0n;
  const valid = received !== null && received <= total;
  const locked = save.isPending || save.isSuccess;

  const choose = (next: CustomerChoice) => {
    setSelected(next);
    setCash('');
    setPicker(null);
    save.reset();
  };

  const submit = () => {
    if (online && draft && quote && valid && !locked) {
      save.mutate(() => invoicePayload(draft, total, received));
    }
  };

  if (!online) {
    return <QueryState offline />;
  }

  if (isAccessFailure(save.error)) {
    return <QueryState error={save.error} />;
  }

  if (isAccessFailure(preview.error)) {
    return <QueryState error={preview.error} />;
  }

  if (picker === 'customer') {
    return (
      <>
        <InvoiceCustomers onChoose={choose} />
        {customer ? <Button label="Cancel change" tone="quiet" onPress={() => setPicker(null)} /> : null}
      </>
    );
  }

  if (picker === 'products') {
    return <InvoiceProducts lines={lines} dispatch={dispatch} onDone={() => setPicker(null)} />;
  }

  if (!customer || (!selected && initial.error)) {
    return (
      <>
        <QueryState busy={initial.isPending} error={initial.error} retry={() => void initial.refetch()} />
        {initial.data && !initial.error ? <ScreenState title="Customer is unavailable" /> : null}
        <Button label="Choose another customer" tone="quiet" onPress={() => setPicker('customer')} />
      </>
    );
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.body}
      refreshControl={draft ? <RefreshControl refreshing={preview.isRefetching} onRefresh={() => void preview.refetch()} /> : undefined}
    >
      <View style={styles.bodyContent} pointerEvents={locked ? 'none' : 'auto'}>
        <Card>
          <RegisterRow title={customer.businessName} detail={customer.phone || customer.accountNumber}
            caption="Change" onPress={() => setPicker('customer')} />
        </Card>
        <Card>
          <SectionTitle title="Items">
            <Button size="sm" tone="secondary" icon="add" label="Add products" onPress={() => setPicker('products')} />
          </SectionTitle>
          {draft && (preview.isPending || preview.error) ? (
            <QueryState busy={preview.isPending} error={preview.error} retry={() => void preview.refetch()} />
          ) : null}
          {draft && preview.error ? lines.map((line) => (
            <RegisterRow
              key={line.productId}
              title={line.name}
              detail={`Quantity ${line.qty}`}
              caption="Remove"
              onPress={() => dispatch({ type: 'replace', lines: lines.filter((item) => item.productId !== line.productId) })}
            />
          )) : null}
          {draft ? quote?.lines.map((line) => (
            <CartLineRow key={line.productId} line={line} lineTotalMinor={line.lineTotalMinor}
              onStep={(productId, delta) => dispatch({ type: 'step', productId, delta })} />
          )) : null}
          {!lines.length ? <Text style={styles.empty}>No products yet</Text> : null}
        </Card>
        {quote ? (
          <Card>
            <RegisterRow title="Total" detail={quote.priceListName ?? friendlyDate(date)} amount={formatRupees(total)} strong />
            {allowPayment ? (
              <View style={styles.cash}>
                <BillingAmount label="Cash received (optional)" due={total} value={cash} onChange={setCash} />
              </View>
            ) : null}
            {valid ? <RegisterRow title="Balance due" amount={formatRupees(total - received)} tone="positive" strong /> : null}
          </Card>
        ) : null}
        {quote && !valid ? <Notice message="Enter a valid amount up to the invoice total." /> : null}
      </View>
      {save.error ? <Notice message={userMessage(save.error)} /> : null}
      <Button label="Post Sales Invoice" icon="checkmark" onPress={submit} busy={locked}
        disabled={!quote || !valid || preview.isFetching} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg },
  body: { paddingHorizontal: space.lg, gap: space.md, paddingBottom: space.lg },
  bodyContent: { gap: space.md },
  cash: { padding: space.lg },
  empty: { ...font.small, paddingHorizontal: space.lg, paddingVertical: space.md },
});
