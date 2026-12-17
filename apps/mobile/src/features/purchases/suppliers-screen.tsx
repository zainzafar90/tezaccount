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
    if (access.cost) {
      router.push({ pathname: '/supplier-detail', params: { supplierId } });

      return;
    }

    const tab = access.bills ? 'bills' : 'payments';

    router.push({ pathname: '/purchases', params: { supplierId, tab } });
  };

  return (
    <PurchaseList
      tab="suppliers"
      title="Suppliers"
      placeholder="Supplier name, code or phone"
      onSelect={access.cost || access.bills || access.payments ? openSupplier : undefined}
      action={access.newSupplier ? <Button size="sm" icon="add" label="New" onPress={() => router.push('/new-supplier')} /> : null}
    />
  );
}
