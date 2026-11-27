import { StyleSheet, Text, View } from 'react-native';

// Placeholder — replaced by the History implementation (Task 8).
export default function HistoryScreen() {
  return (
    <View style={styles.center}>
      <Text style={styles.label}>History</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 16 },
});
