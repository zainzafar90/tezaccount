import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { logFailure } from '../../core/api-error';
import { Button } from '../../design/button';
import { PageHeader } from '../../design/register';
import { Screen } from '../../design/screen';
import { useToast } from '../../design/toast';
import { colors, font, radius, space } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useSignOut } from '../auth/use-session';
import { useWorkspace } from '../auth/workspace-context';
import { usePos } from '../pos/pos-provider';
import { unsyncedCount } from '../pos/pos-queue';
import { webAppUrl, webAreas } from './web-areas';

function SignOut({ waiting = 0 }: { waiting?: number }) {
  const signOut = useSignOut();
  const toast = useToast();

  const confirm = () => {
    const warning = waiting > 0
      ? `Sales waiting to sync (${waiting}) will stay on this phone and sync after you sign in again.`
      : 'You can sign in again any time.';

    Alert.alert('Sign out?', warning, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out', style: 'destructive',
        onPress: () => signOut.mutate(undefined, {
          onError: (error) => {
            logFailure('Sign out', error);
            toast('Couldn’t confirm sign out with the server.');
          },
        }),
      },
    ]);
  };

  return <Button label="Sign out" tone="quiet" onPress={confirm} busy={signOut.isPending} />;
}

function PosSignOut() {
  const { sales } = usePos();

  return <SignOut waiting={unsyncedCount(sales)} />;
}

interface AreaLinkProps {
  title: string;
  description: string;
  onPress: () => void;
  external?: boolean;
}

function AreaLink({ title, description, onPress, external }: AreaLinkProps) {
  return (
    <Pressable
      accessibilityRole={external ? 'link' : 'button'}
      accessibilityLabel={`${title}. ${description}`}
      accessibilityHint={external ? 'Opens in your browser' : undefined}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.label}>
        <Text style={font.label}>{title}</Text>
        <Text style={font.small}>{description}</Text>
      </View>
      <Ionicons name={external ? 'open-outline' : 'chevron-forward'} size={20} color={colors.accentText} />
    </Pressable>
  );
}

export function MoreScreen() {
  const { session, organization, online } = useWorkspace();
  const router = useRouter();
  const toast = useToast();
  const access = accessFor(session);
  const links = webAreas(session);

  const open = async (path: string) => {
    if (!online) {
      toast('Connect to the internet to use the web app.');

      return;
    }

    const extra = Constants.expoConfig?.extra;

    try {
      await Linking.openURL(webAppUrl(path, extra?.webUrl, extra?.apiUrl));
    } catch (error) {
      logFailure('Open web app', error);
      toast('Couldn’t open the web app. Check the web address and browser.');
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.body}>
        <PageHeader title="More">
          {access.pos ? <PosSignOut /> : <SignOut />}
        </PageHeader>
        <View style={styles.account} accessible>
          <Text style={font.heading}>{organization.name}</Text>
          <Text style={font.body}>{session.user.name}</Text>
          <Text style={font.small}>{session.user.email}</Text>
          <Text style={styles.role}>{session.actorRole} · {organization.baseCurrency}</Text>
        </View>
        {access.suppliers || access.bills || access.payments ? (
          <View>
            <Text accessibilityRole="header" style={font.heading}>Purchases</Text>
            {access.suppliers ? (
              <AreaLink title="Suppliers" description="Find a supplier by name or phone" onPress={() => router.push('/suppliers')} />
            ) : null}
            {access.bills ? (
              <AreaLink title="Supplier bills" description="Review open and paid bills" onPress={() => router.push('/purchases?tab=bills')} />
            ) : null}
            {access.payments ? (
              <AreaLink title="Supplier payments" description="Review payments to suppliers" onPress={() => router.push('/purchases?tab=payments')} />
            ) : null}
          </View>
        ) : null}
        {links.length > 0 ? (
          <View>
            <Text accessibilityRole="header" style={font.heading}>Use the web app</Text>
            {!online ? <Text style={font.small}>Connect to the internet to open these links.</Text> : null}
            {links.map(({ path, title, description }) => (
              <AreaLink key={path} title={title} description={description} external onPress={() => void open(path)} />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg, gap: space.lg },
  account: { padding: space.lg, backgroundColor: colors.accentSoft, borderRadius: radius.lg, gap: space.xs },
  role: { ...font.small, fontWeight: '600', textTransform: 'capitalize', color: colors.accentText },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  label: { flex: 1, gap: space.xs },
  pressed: { backgroundColor: colors.selected },
});
