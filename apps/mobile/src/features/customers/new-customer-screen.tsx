import { ScrollView } from 'react-native';
import { PageHeader } from '../../design/register';
import { Screen } from '../../design/screen';
import { space } from '../../design/tokens';
import { CustomerForm } from './customer-form';

export function NewCustomerScreen() {
  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }} keyboardShouldPersistTaps="handled">
        <PageHeader title="New customer" back />
        <CustomerForm />
      </ScrollView>
    </Screen>
  );
}
