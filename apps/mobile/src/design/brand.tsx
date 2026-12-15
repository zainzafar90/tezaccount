import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from './tokens';

export function Brand() {
  return (
    <View style={styles.brand} accessible accessibilityLabel="TezAccount">
      <View style={styles.mark}>
        <Ionicons name="flash" color={colors.bg} size={24} />
      </View>
      <Text style={styles.name}>TezAccount</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mark: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.accent },
  name: { fontSize: 21, letterSpacing: -0.8, fontWeight: '800', color: colors.accentText },
});
