import { StyleSheet, Text, View } from 'react-native';

// Placeholder — replaced by the Feed implementation (Task 7).
export default function FeedScreen() {
  return (
    <View style={styles.center}>
      <Text style={styles.label}>Feed</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 16 },
});
