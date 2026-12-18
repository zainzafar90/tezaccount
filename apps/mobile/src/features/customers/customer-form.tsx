import { useNavigation, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { isAccessFailure, logFailure, userMessage } from '../../core/api-error';
import { Button } from '../../design/button';
import { Panel } from '../../design/card';
import { QueryState } from '../../design/register';
import { Notice } from '../../design/screen-state';
import { TextField } from '../../design/text-field';
import { useToast } from '../../design/toast';
import { space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { customerInput } from './customer-register';
import { useSaveCustomer } from './customer.api';

interface FormProps {
  customer?: { id: string; businessName: string; phone: string };
}

export function CustomerForm({ customer }: FormProps) {
  const router = useRouter();
  const navigation = useNavigation();
  const toast = useToast();
  const { online } = useWorkspace();
  const [name, setName] = useState(customer?.businessName ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const save = useSaveCustomer(customer?.id);
  const valid = customerInput(name, phone, Boolean(customer)).success;
  const unchanged = customer && name.trim() === customer.businessName && phone.trim() === customer.phone;
  const allowed = online && valid && !unchanged;

  const submit = () => {
    if (!allowed || save.isPending) {
      return;
    }

    save.mutate({ name, phone }, {
      onSuccess: () => {
        toast(customer ? 'Customer updated' : 'Customer added', 'success');

        if (navigation.isFocused() && router.canGoBack()) {
          router.back();
        } else if (navigation.isFocused()) {
          router.replace('/customers');
        }
      },
      onError: (error) => {
        logFailure(customer ? 'Edit customer' : 'New customer', error);
        toast(userMessage(error), 'error');
      },
    });
  };

  if (isAccessFailure(save.error)) {
    return <QueryState error={save.error} />;
  }

  return (
    <View style={styles.form}>
      <Panel>
        <TextField
            label="Business name" value={name} onChangeText={setName} maxLength={255}
          editable={!save.isPending} autoCapitalize="words" autoCorrect={false}
        />
        {name && !valid ? <Notice message="Enter at least two characters for the business name." /> : null}
        <TextField
          label="Phone (optional)" value={phone} onChangeText={setPhone} maxLength={40}
          editable={!save.isPending} keyboardType="phone-pad" onSubmitEditing={submit}
        />
      </Panel>
      {save.error ? <Notice message={userMessage(save.error)} /> : null}
      <QueryState offline={!online} />
      <Button
        label={customer ? 'Save Changes' : 'Save Customer'} icon="checkmark"
        onPress={submit} busy={save.isPending} disabled={!allowed}
      />
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: space.md } });
