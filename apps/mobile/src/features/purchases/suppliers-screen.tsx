import { useRouter } from 'expo-router';
import { Button } from '../../design/button';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { PurchaseList } from './purchase-list';

export function SuppliersScreen() {
  const { session } = useWorkspace();
  const router = useRouter();
  const access = accessFor(session);

  const openSupplier = (supplierId: string) => {
    const tab = access.bills ? 'bills' : 'payments';

    router.push({ pathname: '/purchases', params: { supplierId, tab } });
  };

  return (
    <PurchaseList
      tab="suppliers"
      title="Suppliers"
      placeholder="Supplier name, code or phone"
      onSelect={access.bills || access.payments ? openSupplier : undefined}
      action={access.newSupplier ? <Button tone="secondary" icon="add" label="New supplier" onPress={() => router.push('/new-supplier')} /> : null}
    />
  );
}
