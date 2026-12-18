import Ionicons from '@expo/vector-icons/Ionicons';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { logFailure } from '../../core/api-error';
import { Button } from '../../design/button';
import { BrandMark } from '../../design/brand';
import { Card } from '../../design/card';
import { PageHeader, RegisterRow, SectionTitle } from '../../design/register';
import { Screen } from '../../design/screen';
import { useToast } from '../../design/toast';
import { colors, font, radius, space, typeface } from '../../design/tokens';
import { accessFor } from '../auth/permissions';
import { useSignOut } from '../auth/use-session';
import { useWorkspace } from '../auth/workspace-context';
import { usePosSmartSettings } from '../pos/pos-pricing.api';
import { usePos } from '../pos/pos-provider';
import { unsyncedCount } from '../pos/pos-queue';
import { AppUpdateRow, PosAppUpdateRow, useOtaRunningInfo } from './app-update-row';
import { appVersionLabel, legalPages, platformBuildNumber, webAppUrl, webAreas } from './web-areas';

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

  return <Button label="Sign out" icon="log-out-outline" tone="danger" onPress={confirm} busy={signOut.isPending} />;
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
      <Ionicons name={external ? 'open-outline' : 'chevron-forward'} size={16} color={colors.muted} />
    </Pressable>
  );
}

export function MoreScreen() {
  const { session, organization, online } = useWorkspace();
  const router = useRouter();
  const toast = useToast();
  const access = accessFor(session);
  const smart = usePosSmartSettings(access.priceLists);
  const priceListsEnabled = smart.data?.priceListsEnabled !== false;
  const showPriceLists = access.priceLists && priceListsEnabled;
  const links = webAreas(session).filter((area) => priceListsEnabled || area.path !== '/inventory/price-lists');
  const config = Constants.expoConfig;
  const ota = useOtaRunningInfo();
  const versionLabel = appVersionLabel({
    version: config?.version,
    buildNumber: platformBuildNumber({
      platform: Platform.OS,
      iosBuildNumber: Constants.platform?.ios?.buildNumber ?? config?.ios?.buildNumber,
      androidVersionCode: config?.android?.versionCode ?? Constants.platform?.android?.versionCode,
    }),
    buildId: config?.extra?.buildId,
    commitSha: config?.extra?.commitSha,
    updateId: ota.updateId,
    isEmbeddedLaunch: ota.isEmbeddedLaunch,
  });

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
        <PageHeader title="More" />
        <Card>
          <View style={styles.account} accessible>
            <BrandMark size={40} />
            <View style={styles.label}>
              <Text style={font.heading}>{organization.name}</Text>
              <Text style={font.small}>{session.user.name} · {session.user.email}</Text>
            </View>
            <Text style={styles.role}>{session.actorRole}</Text>
          </View>
        </Card>
        {showPriceLists ? (
          <Card>
            <SectionTitle title="Pricing" />
            <AreaLink title="Price Lists" description="View custom rates and assigned customers" onPress={() => router.push('/price-lists')} />
          </Card>
        ) : null}
        {access.suppliers || access.bills || access.payments ? (
          <Card>
            <SectionTitle title="Purchases" />
            {access.suppliers ? (
              <AreaLink title="Suppliers" description="Find a supplier by name or phone" onPress={() => router.push('/suppliers')} />
            ) : null}
            {access.bills ? (
              <AreaLink title="Supplier Bills" description="Review open and paid bills" onPress={() => router.push('/purchases?tab=bills')} />
            ) : null}
            {access.payments ? (
              <AreaLink title="Supplier Payments" description="Review payments to suppliers" onPress={() => router.push('/purchases?tab=payments')} />
            ) : null}
          </Card>
        ) : null}
        {links.length > 0 ? (
          <Card>
            <SectionTitle title="Open in web app" detail={online ? 'Bigger settings and reports live on the web.' : 'Connect to the internet to open these links.'} />
            {links.map(({ path, title, description }) => (
              <AreaLink key={path} title={title} description={description} external onPress={() => void open(path)} />
            ))}
          </Card>
        ) : null}
        <Card>
          <SectionTitle title="About" />
          <RegisterRow title="Version" caption={versionLabel} />
          {access.pos ? <PosAppUpdateRow /> : <AppUpdateRow />}
          {legalPages.map(({ path, title, description }) => (
            <AreaLink key={path} title={title} description={description} external onPress={() => void open(path)} />
          ))}
        </Card>
        {access.pos ? <PosSignOut /> : <SignOut />}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  account: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  role: {
    fontSize: 12,
    ...typeface.medium,
    textTransform: 'capitalize',
    color: colors.subtle,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 6,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  label: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { backgroundColor: colors.surface },
});
