import Ionicons from '@expo/vector-icons/Ionicons';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { IconButton } from '../../design/button';
import { Card } from '../../design/card';
import { RegisterRow } from '../../design/register';
import { Screen } from '../../design/screen';
import { Notice } from '../../design/screen-state';
import { colors, font, space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { InvoiceCustomers } from '../billing/invoice-pickers';
import {
  AUTO_PRICE_LIST,
  STANDARD_PRICE_LIST,
  type PosCustomer,
  type PriceListOption,
  type PriceListSelection,
} from './pos-pricing';

interface CustomerSheetProps {
  visible: boolean;
  selected: PosCustomer | null;
  onSelect: (customer: PosCustomer | null) => void;
  onClose: () => void;
}

interface PriceListSheetProps {
  visible: boolean;
  selection: PriceListSelection;
  options: readonly PriceListOption[];
  resolvedName: string | null;
  onSelect: (selection: PriceListSelection) => void;
  onClose: () => void;
}

function SelectedMark({ active }: { active: boolean }) {
  if (!active) {
    return null;
  }

  return <Ionicons name="checkmark-circle" size={20} color={colors.accent} />;
}

export function PosCustomerSheet({ visible, selected, onSelect, onClose }: CustomerSheetProps) {
  const { online } = useWorkspace();

  const choose = (next: PosCustomer | null) => {
    onSelect(next);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <Screen edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={font.title}>Customer</Text>
          <IconButton icon="close" label="Close customer picker" onPress={onClose} />
        </View>
        <View style={styles.walkIn}>
          <Card>
            <RegisterRow
              title="Walk-in customer"
              detail="Cash counter sale"
              trailing={<SelectedMark active={selected === null} />}
              onPress={() => choose(null)}
            />
          </Card>
        </View>
        {online ? (
          <InvoiceCustomers onChoose={(customer) => choose(customer)} />
        ) : (
          <View style={styles.offline}>
            <Notice message="Connect to the internet to choose a named customer." />
          </View>
        )}
      </Screen>
    </Modal>
  );
}

export function PosPriceListSheet({
  visible,
  selection,
  options,
  resolvedName,
  onSelect,
  onClose,
}: PriceListSheetProps) {
  const choose = (next: PriceListSelection) => {
    onSelect(next);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <Screen edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={font.title}>Price list</Text>
          <IconButton icon="close" label="Close price list picker" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <Card>
            <RegisterRow
              title="Auto"
              detail={resolvedName ? `Using ${resolvedName}` : 'Customer tier or organization default'}
              trailing={<SelectedMark active={selection.kind === 'auto'} />}
              onPress={() => choose(AUTO_PRICE_LIST)}
            />
            <RegisterRow
              title="Standard"
              detail="Base catalog rates without a price list"
              trailing={<SelectedMark active={selection.kind === 'standard'} />}
              onPress={() => choose(STANDARD_PRICE_LIST)}
            />
            {options.map((option) => (
              <RegisterRow
                key={option.id}
                title={option.name}
                detail={option.isDefault ? 'Default price list' : 'Custom price list'}
                trailing={<SelectedMark active={selection.kind === 'list' && selection.id === option.id} />}
                onPress={() => choose({ kind: 'list', id: option.id, name: option.name })}
              />
            ))}
          </Card>
          <Text style={styles.note}>Price lists are view-only in mobile. Create or update tiers in the web app.</Text>
        </ScrollView>
      </Screen>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: space.lg,
    paddingRight: space.sm,
    paddingTop: space.sm,
    paddingBottom: space.xs,
  },
  walkIn: { paddingHorizontal: space.lg, paddingBottom: space.md },
  offline: { paddingHorizontal: space.lg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  note: { ...font.small, textAlign: 'center', paddingHorizontal: space.md },
});
