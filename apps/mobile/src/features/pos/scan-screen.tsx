import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult, type BarcodeType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../../design/button';
import { formatRupees } from '../../design/money';
import { Screen } from '../../design/screen';
import { colors, font, radius, space } from '../../design/tokens';
import { useWorkspace } from '../auth/workspace-context';
import { findByScan } from '../catalog/catalog-search';
import { useCatalog } from '../catalog/use-catalog';
import { cartItemCount } from './pos-cart';
import { usePos } from './pos-provider';
import { priceCart } from './pos-quote';
import { gateScan } from './scan-gate';

const BARCODE_TYPES: BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'itf14', 'qr'];

type Banner = { tone: 'ok' | 'miss'; text: string };

function PermissionAsk({ canAskAgain, onAsk, onClose }: { canAskAgain: boolean; onAsk: () => void; onClose: () => void }) {
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.ask}>
        <Text style={font.heading}>Camera needed to scan</Text>
        <Text style={font.small}>{canAskAgain ? 'Allow the camera to scan product barcodes.' : 'Turn on camera access for TezAccount in phone settings.'}</Text>
        {canAskAgain ? <Button label="Allow camera" onPress={onAsk} /> : null}
        <Button label="Close" tone="secondary" onPress={onClose} />
      </View>
    </Screen>
  );
}

export function ScanScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const { organization } = useWorkspace();
  const { index } = useCatalog(organization.id);
  const { cart, cartDispatch } = usePos();
  const lastScan = useRef({ code: '', at: 0 });
  const [banner, setBanner] = useState<Banner | null>(null);
  const totalMinor = useMemo(() => priceCart(cart).totalMinor, [cart]);

  const onScan = useCallback(({ data }: BarcodeScanningResult) => {
    const gate = gateScan(lastScan.current, data, Date.now());

    lastScan.current = gate.last;

    if (!gate.accept) {
      return;
    }

    const product = findByScan(index, data);

    if (!product) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setBanner({ tone: 'miss', text: `No product with code ${data.slice(0, 32)}` });

      return;
    }

    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    cartDispatch({ type: 'add', product });
    setBanner({ tone: 'ok', text: `Added ${product.name}` });
  }, [index, cartDispatch]);

  if (!permission) {
    return <Screen><View /></Screen>;
  }

  if (!permission.granted) {
    return <PermissionAsk canAskAgain={permission.canAskAgain} onAsk={() => void requestPermission()} onClose={() => router.back()} />;
  }

  const count = cartItemCount(cart);

  return (
    <View style={styles.root}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }} onBarcodeScanned={onScan} />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close scanner" onPress={() => router.back()} style={styles.close}>
            <Ionicons name="close" size={26} color="#ffffff" />
          </Pressable>
          {banner ? <Text style={[styles.banner, banner.tone === 'miss' && styles.miss]} numberOfLines={2}>{banner.text}</Text> : null}
        </View>
        <View style={styles.frame} />
        <View style={styles.bottom}>
          <Text style={styles.cart}>{count === 0 ? 'Point at a barcode' : `${count} items · ${formatRupees(totalMinor)}`}</Text>
          <Button label={count > 0 ? 'Checkout' : 'Done'} onPress={() => (count > 0 ? router.replace('/checkout') : router.back())} />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  overlay: { flex: 1, justifyContent: 'space-between', padding: space.lg },
  top: { gap: space.md },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  banner: { alignSelf: 'center', backgroundColor: colors.accent, color: '#ffffff', fontSize: 15, fontWeight: '700', paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, overflow: 'hidden' },
  miss: { backgroundColor: colors.danger },
  frame: { alignSelf: 'center', width: '80%', aspectRatio: 1.6, borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)', borderRadius: radius.lg },
  bottom: { gap: space.md, backgroundColor: 'rgba(0,0,0,0.55)', padding: space.lg, borderRadius: radius.lg },
  cart: { color: '#ffffff', fontSize: 16, fontWeight: '600', textAlign: 'center' },
  ask: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.lg },
});
