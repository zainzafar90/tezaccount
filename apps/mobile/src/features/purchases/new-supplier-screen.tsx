import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { ApiError, logFailure, userMessage } from '../../core/api-error';
import { Button } from '../../design/button';
import { Panel } from '../../design/card';
import { PageHeader, QueryState } from '../../design/register';
import { Screen } from '../../design/screen';
import { Notice } from '../../design/screen-state';
import { TextField } from '../../design/text-field';
import { useToast } from '../../design/toast';
import { space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useWorkspace } from '../auth/workspace-context';
import { supplierInput } from './purchase-register';
import { useNewSupplier } from './purchases.api';

export function NewSupplierScreen() {
  const { session, online } = useWorkspace();
  const router = useRouter();
  const toast = useToast();
  const create = useNewSupplier();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const input = supplierInput(name, phone);
  const denied = !accessFor(session).newSupplier || (create.error instanceof ApiError && create.error.status === 403);

  const save = () => {
    if (denied || !online || !input.success || create.isPending) {
      return;
    }

    create.mutate(input.data, {
      onSuccess: () => {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/suppliers');
        }

        toast('Supplier added', 'success');
      },
      onError: (error) => {
        logFailure('Create supplier', error);
        toast(userMessage(error), 'error');
      },
    });
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <PageHeader title="New Supplier" back />
        {denied ? <Notice message="You don’t have access. Ask your owner for permission." /> : (
          <>
            <Panel>
            <TextField
              label="Business name"
              value={name}
              onChangeText={setName}
              editable={!create.isPending}
              maxLength={255}
              autoCapitalize="words"
            />
            {name && !input.success ? <Notice message="Enter at least two characters for the business name." /> : null}
            <TextField
              label="Phone (optional)"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              editable={!create.isPending}
              maxLength={40}
            />
            </Panel>
            {create.error ? <Notice message={userMessage(create.error)} /> : null}
            <QueryState offline={!online} />
            <Button
              label="Save Supplier"
              disabled={!online || !input.success}
              busy={create.isPending}
              icon="checkmark"
              onPress={save}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.lg },
});
