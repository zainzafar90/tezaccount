import { ScrollView } from 'react-native';
import { PageHeader } from '../../design/register';
import { Screen } from '../../design/screen';
import { space } from '../../design/tokens';
import { CustomerForm } from './customer-form';

export function NewCustomerScreen() {
  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md }} keyboardShouldPersistTaps="handled">
        <PageHeader title="New Customer" back />
        <CustomerForm />
      </ScrollView>
    </Screen>
  );
}
