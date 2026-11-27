import { StyleSheet, Text, View } from 'react-native';

// Reserved 5th tab slot. Ships hidden (href: null in the tabs layout) until
// the group it will host is decided.
export default function ReservedScreen() {
  return (
    <View style={styles.center}>
      <Text style={styles.label}>Reserved</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 16 },
});
