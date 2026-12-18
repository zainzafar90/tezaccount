import { CameraView, useCameraPermissions, type BarcodeScanningResult, type BarcodeType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, IconButton } from '../../design/button';
import { formatRupees } from '../../design/money';
import { Screen } from '../../design/screen';
import { ScreenState } from '../../design/screen-state';
import { colors, font, radius, space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { CatalogEmpty } from '../catalog/catalog-empty';
import { findByScan } from '../catalog/catalog-search';
import { stockBlockReason } from '../catalog/catalog-stock';
import { useCatalog } from '../catalog/use-catalog';
import { cartItemCount } from './pos-cart';
import { usePos } from './pos-provider';
import { priceCart } from './pos-quote';
import { ScanFrame } from './scan-frame';
import { gateScan } from './scan-gate';

type Banner = { tone: 'ok' | 'miss'; text: string };

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'itf14', 'qr'];

export function ScanScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const { organization } = useWorkspace();
  const { cart, cartDispatch, sales } = usePos();
  const catalog = useCatalog(organization.id, sales);
  const lastScan = useRef({ code: '', at: 0 });
  const [banner, setBanner] = useState<Banner | null>(null);
  const [cameraFailed, setCameraFailed] = useState(false);
  const totalMinor = useMemo(() => priceCart(cart).totalMinor, [cart]);
  const qtyById = useMemo(() => new Map(cart.map((line) => [line.productId, line.qty])), [cart]);
  const { index } = catalog;
  const count = cartItemCount(cart);

  const onScan = useCallback(({ data }: BarcodeScanningResult) => {
    const gate = gateScan(lastScan.current, data, Date.now());

    lastScan.current = gate.last;

    if (!gate.accept) {
      return;
    }

    const product = findByScan(index, data);

    if (!product) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setBanner({ tone: 'miss', text: `No match for ${data.slice(0, 32)}` });

      return;
    }

    const blocked = stockBlockReason(product, qtyById.get(product.id) ?? 0);

    if (blocked) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setBanner({ tone: 'miss', text: blocked });

      return;
    }

    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    cartDispatch({ type: 'add', product });
    setBanner({ tone: 'ok', text: `Added ${product.name}` });
  }, [index, cartDispatch, qtyById]);

  const close = () => router.back();

  if (!permission || !permission.granted || cameraFailed || !index.length) {
    return (
      <Screen edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.ask}>
          {!permission ? <ScreenState busy title="Checking camera access…" /> : null}
          {permission && !permission.granted ? (
            <ScreenState
              icon="camera-outline"
              title="Camera access needed"
              detail={permission.canAskAgain ? 'Allow TezAccount to scan product barcodes.' : 'Turn on camera access for TezAccount in your phone settings.'}
            >
              {permission.canAskAgain ? <Button label="Allow camera" onPress={() => void requestPermission()} /> : null}
            </ScreenState>
          ) : null}
          {cameraFailed ? (
            <ScreenState icon="videocam-off-outline" title="Camera unavailable" detail="Close the scanner and search by name or code on the Sale tab." />
          ) : null}
          {permission?.granted && !cameraFailed ? <CatalogEmpty catalog={catalog} /> : null}
          <Button label="Close scanner" tone="secondary" onPress={close} />
        </ScrollView>
      </Screen>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
        onBarcodeScanned={onScan}
        onMountError={() => setCameraFailed(true)}
      />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <IconButton icon="close" label="Close scanner" inverse onPress={close} />
          <Text accessibilityRole="header" style={styles.title}>Scan barcode</Text>
        </View>
        <ScanFrame />
        <View style={styles.bottom}>
          <ScrollView style={styles.feedback}>
            <Text accessibilityLiveRegion="polite" style={[styles.message, banner?.tone === 'miss' && styles.miss]}>
              {banner?.text ?? 'Point at a barcode'}
            </Text>
            <Text style={styles.detail}>Keep the barcode inside the frame.</Text>
          </ScrollView>
          {count > 0 ? (
            <View style={styles.cart}>
              <Text style={font.label}>{count} {count === 1 ? 'item' : 'items'}</Text>
              <Text style={font.money}>{formatRupees(totalMinor)}</Text>
            </View>
          ) : null}
          <Button label={count > 0 ? 'Checkout' : 'Done'} onPress={() => (count > 0 ? router.replace('/checkout') : close())} />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.text },
  overlay: { flex: 1, justifyContent: 'space-between', padding: space.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { ...font.heading, color: colors.bg, backgroundColor: 'rgba(0,0,0,0.55)', padding: space.sm, borderRadius: radius.sm, overflow: 'hidden' },
  bottom: { gap: space.md, backgroundColor: colors.bg, padding: space.lg, borderRadius: radius.lg },
  feedback: { flexGrow: 0, maxHeight: 120 },
  message: { ...font.heading, textAlign: 'center', color: colors.accentText },
  miss: { color: colors.warn },
  detail: { ...font.small, textAlign: 'center', paddingTop: space.xs },
  cart: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.xs },
  ask: { flexGrow: 1, justifyContent: 'center', padding: space.lg },
});
