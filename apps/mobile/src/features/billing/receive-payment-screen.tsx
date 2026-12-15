import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { isAccessFailure, userMessage } from '../../core/api-error';
import { businessDate } from '../../core/business-date';
import { Button } from '../../design/button';
import { Card } from '../../design/card';
import { friendlyDate } from '../../design/friendly-date';
import { formatRupees, readMinor } from '../../design/money';
import { PageHeader, QueryState, RegisterRow, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { Notice, ScreenState } from '../../design/screen-state';
import { SummaryCard } from '../../design/summary-card';
import { Segments } from '../../design/segments';
import { TextField } from '../../design/text-field';
import { colors, font, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { useCustomer } from '../customers/customer.api';
import { invoiceStatus } from '../sales/sales-register';
import { useInvoiceDetail } from '../sales/sales.api';
import { BillingAmount } from './billing-amount';
import { billingAmount, paymentPayload, receiptModes, type ReceiptMode } from './billing-payload';
import { postPayment, useReceiptBanks } from './billing.api';
import { useBillingPost } from './use-billing-post';

interface PaymentTarget {
  customerId: string;
  name: string;
  due: bigint;
  invoiceId?: string;
  invoiceNumber?: string;
}

function PaymentForm({ customerId, name, due, invoiceId, invoiceNumber }: PaymentTarget) {
  const { online } = useWorkspace();
  const [date] = useState(() => businessDate());
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<ReceiptMode>('Cash');
  const [account, setAccount] = useState('');
  const [reference, setReference] = useState('');
  const banks = useReceiptBanks(mode !== 'Cash');
  const save = useBillingPost('payment', postPayment);
  const amountMinor = billingAmount(amount);
  const accounts = banks.error ? [] : banks.data ?? [];
  const bankReady = mode === 'Cash' || accounts.some((bank) => bank.code === account);
  const valid = amountMinor !== null && amountMinor > 0n && (!invoiceId || amountMinor <= due);
  const locked = save.isPending || save.isSuccess;
  const message = invoiceId ? 'Enter a positive amount up to the balance due.' : 'Enter a valid amount above zero.';

  const changeMode = (value: string) => {
    if (value === 'Cash' || value === 'Bank' || value === 'Cheque') {
      setMode(value);
      setReference('');
      setAccount('');
      save.reset();
    }
  };

  const submit = () => {
    if (online && valid && bankReady && !locked) {
      save.mutate(() => paymentPayload({ customerId, invoiceId, paymentDate: date, amountMinor, mode, account, reference }));
    }
  };

  if (!online) {
    return <QueryState offline />;
  }

  if (isAccessFailure(save.error)) {
    return <QueryState error={save.error} />;
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
      <View style={styles.fields} pointerEvents={locked ? 'none' : 'auto'}>
        <SummaryCard
          label={due < 0n ? 'Customer advance' : 'Balance due'}
          tone={due < 0n ? 'credit' : 'positive'}
          large
          amount={formatRupees(due < 0n ? -due : due)}
          detail={[name, invoiceNumber].filter(Boolean).join(' · ')}
        />
        <Card>
          <View style={styles.form}>
            <BillingAmount label="Amount received" due={due} value={amount} onChange={setAmount} />
            {amount.trim() && !valid ? <Notice message={message} /> : null}
            {!invoiceId ? <Text style={font.small}>Pays the oldest open invoices first. Any extra becomes customer advance.</Text> : null}
            <Text style={font.label}>Payment method</Text>
            <Segments options={Object.keys(receiptModes)} value={mode} onChange={changeMode} />
          </View>
          <RegisterRow title="Payment date" amount={friendlyDate(date)} />
        </Card>
        {mode !== 'Cash' ? (
          <Card>
            <SectionTitle title={mode === 'Bank' ? 'Bank transfer to' : 'Deposit cheque in'} />
            {banks.isPending || banks.error ? <QueryState error={banks.error} busy={banks.isPending} retry={() => void banks.refetch()} /> : null}
            {accounts.map((bank) => (
              <RegisterRow
                key={bank.code}
                title={bank.name}
                onPress={() => setAccount(bank.code)}
                trailing={<Ionicons name={bank.code === account ? 'radio-button-on' : 'radio-button-off'} size={20} color={bank.code === account ? colors.accent : colors.outline} />}
              />
            ))}
            {banks.data && !banks.error && !accounts.length ? (
              <ScreenState title="No bank accounts" detail="Add a payment-enabled bank account on the web app." />
            ) : null}
            <View style={styles.form}>
              <TextField label={mode === 'Bank' ? 'Reference (optional)' : 'Cheque number (optional)'}
                value={reference} onChangeText={setReference} maxLength={120} />
              {mode === 'Cheque' ? <Text style={font.small}>Record Post-Dated Cheques on the web app.</Text> : null}
            </View>
          </Card>
        ) : null}
      </View>
      {save.error ? <Notice message={userMessage(save.error)} /> : null}
      <Button icon="checkmark" label="Save Receipt" onPress={submit} busy={locked} disabled={!valid || !bankReady} />
    </ScrollView>
  );
}

export function ReceivePaymentScreen() {
  const { session, online } = useWorkspace();
  const params = useLocalSearchParams<{ customerId?: string; invoiceId?: string }>();
  const access = accessFor(session);
  const invoiceId = z.uuid().safeParse(params.invoiceId).data;
  const customerId = z.uuid().safeParse(params.customerId).data;
  const fromInvoice = Boolean(access.receive && access.invoices && invoiceId);
  const fromCustomer = Boolean(access.receive && access.customers && access.khata && customerId && params.invoiceId === undefined);
  const document = useInvoiceDetail(invoiceId ?? '', fromInvoice);
  const customer = useCustomer(customerId ?? '', fromCustomer);
  const query = fromInvoice ? document : customer;
  const invoice = document.data?.invoice;
  const party = document.data?.customer;
  const status = invoice && invoiceStatus(invoice);
  let target: PaymentTarget | undefined;

  if (fromInvoice && invoice && invoice.id === invoiceId && status?.open && party?.id) {
    target = { customerId: party.id, name: party.name, invoiceId, invoiceNumber: invoice.invoiceNumber, due: status.due };
  } else if (fromCustomer && customer.data && customer.data.id === customerId) {
    const { businessName, openReceivable, openReceivableMinor } = customer.data;

    target = { customerId, name: businessName, due: readMinor(openReceivable, openReceivableMinor) };
  }

  const unavailable = !fromInvoice && !fromCustomer;
  const closed = !query.error && !query.isPending && !target;

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}><PageHeader title="Receive Payment" back /></View>
      {unavailable || closed ? (
        <ScreenState title="Payment unavailable" detail="Choose a customer or an open Sales Invoice." />
      ) : null}
      {!unavailable && !closed && (!target || query.error) ? (
        <QueryState offline={!online} busy={query.isPending} error={query.error} retry={() => void query.refetch()} />
      ) : null}
      {target && !query.error ? <PaymentForm {...target} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space.lg },
  body: { paddingHorizontal: space.lg, gap: space.md, paddingBottom: space.lg },
  fields: { gap: space.md },
  form: { padding: space.lg, gap: space.md },
});
