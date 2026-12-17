import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { FilterChips, Segments } from '../../design/segments';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { PurchaseList } from './purchase-list';

export function PurchasesScreen() {
  const { session } = useWorkspace();
  const router = useRouter();
  const { tab, supplierId } = useLocalSearchParams<{ tab?: string; supplierId?: string }>();
  const [status, setStatus] = useState('All');
  const access = accessFor(session);
  const bills = tab === 'bills' || (!tab && access.bills);
  const both = access.bills && access.payments;
  const title = bills ? 'Supplier Bills' : 'Supplier Payments';
  const billFilters = access.supplierCredits ? ['All', 'Open', 'Paid', 'Credits'] : ['All', 'Open', 'Paid'];
  const filters = bills ? billFilters : ['All', 'Posted', 'Voided'];

  const changeTab = (value: string) => {
    setStatus('All');
    router.setParams({ tab: value === 'Bills' ? 'bills' : 'payments' });
  };

  const openDocument = (id: string) => {
    if (bills) {
      router.push({ pathname: '/supplier-bill-detail', params: { billId: id } });
    } else {
      router.push({ pathname: '/supplier-payment-detail', params: { paymentId: id } });
    }
  };

  return (
    <PurchaseList
      tab={bills ? 'bills' : 'payments'}
      title={both ? 'Purchases' : title}
      placeholder={bills ? 'Supplier or bill number' : 'Supplier or payment number'}
      status={filters.includes(status) ? status : 'All'}
      supplierId={supplierId}
      onSelect={openDocument}
      clearSupplier={() => router.setParams({ supplierId: '' })}
      tabs={both ? <Segments options={['Bills', 'Payments']} value={bills ? 'Bills' : 'Payments'} onChange={changeTab} /> : null}
    >
      <FilterChips options={filters} value={status} onChange={setStatus} />
    </PurchaseList>
  );
}
