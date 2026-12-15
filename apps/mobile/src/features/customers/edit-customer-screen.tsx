import { useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { z } from 'zod';
import { PageHeader, QueryState } from '../../design/register';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { CustomerForm } from './customer-form';
import { useCustomerForEdit } from './customer.api';

export function EditCustomerScreen() {
  const { customerId } = useLocalSearchParams<{ customerId: string }>();
  const { online } = useWorkspace();
  const query = useCustomerForEdit(customerId);
  const valid = z.string().uuid().safeParse(customerId).success;

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }} keyboardShouldPersistTaps="handled">
        <PageHeader title="Edit Customer" back />
        {!valid ? <ScreenState title="Customer not found" /> : null}
        {valid && query.data && !query.error ? <CustomerForm customer={query.data} /> : null}
        {valid && (!query.data || query.error) ? (
          <QueryState error={query.error} busy={query.isFetching} offline={!online} retry={() => void query.refetch()} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}
