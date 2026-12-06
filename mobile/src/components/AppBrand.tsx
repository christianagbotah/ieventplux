/** Same ticket mark and split iEvent/Plux wordmark as the web application bar. */
import { Image, StyleSheet, Text, View } from 'react-native'
import { theme } from '../theme'

export function AppBrand({ inverted = false,compact=false }: { inverted?: boolean;compact?:boolean }) {
  return <View style={styles.row} accessibilityLabel="iEventPlux">
    {!compact&&<View style={styles.icon}>
      {/* Expo resolves bundled raster assets through a static require. */}
      {/* eslint-disable-next-line @typescript-eslint/no-require-imports */}
      <Image source={require('../../assets/brand/logo.png')} style={styles.mark} resizeMode="contain" accessibilityIgnoresInvertColors/>
    </View>}
    <Text numberOfLines={1} style={[styles.word,compact&&{fontSize:15}, inverted && styles.inverted]}>iEvent<Text style={[styles.accent, inverted && styles.invertedAccent]}>Plux</Text></Text>
  </View>
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  mark: {width:32,height:32},
  word: { fontSize: 18, color: theme.colors.text, fontWeight: '900', letterSpacing: -.45 },
  accent: { color: theme.colors.primary },
  inverted: { color: '#ffffff' },
  invertedAccent: { color: '#54e3ce' },
})
