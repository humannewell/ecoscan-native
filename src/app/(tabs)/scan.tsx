import { StyleSheet, Text, View } from 'react-native';

// Placeholder — replaced by the Scan implementation (Task 6).
export default function ScanScreen() {
  return (
    <View style={styles.center}>
      <Text style={styles.label}>Scan</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 16 },
});
