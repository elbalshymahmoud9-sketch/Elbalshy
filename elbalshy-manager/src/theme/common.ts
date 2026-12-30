import { StyleSheet } from 'react-native';
import { brand } from './brand';

const c = brand.colors;

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.background },
  content: { padding: 24, paddingTop: 70, paddingBottom: 80, gap: 12 },
  title: { fontSize: 28, color: c.text, textAlign: 'center' },
  input: { borderBottomWidth: 1, borderColor: c.primary, padding: 10, textAlign: 'center', color: c.text },
  button: { backgroundColor: c.primary, borderRadius: 30, padding: 14, alignItems: 'center' },
  buttonText: { color: c.background, fontSize: 16 },
  card: { backgroundColor: c.soft, borderRadius: 16, padding: 14, alignItems: 'center', gap: 4 },
  big: { fontSize: 18, color: c.text, textAlign: 'center' },
  muted: { color: c.muted, textAlign: 'center' },
});
