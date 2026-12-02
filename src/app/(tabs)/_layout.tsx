import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, Text } from 'react-native';

// Web only. The framed desktop card (overflow: hidden, radius 24) clips the
// tab bar flush against its bottom edge, so labels lose their descenders —
// the extra padding lifts them clear. Active tint goes green to match the
// EcoScan accent, label ink follows --eco-ink. Native keeps its defaults.
const WEB_TAB_OPTIONS = Platform.select({
  web: {
    tabBarActiveTintColor: '#16A34A',
    tabBarInactiveTintColor: '#71717a',
    tabBarStyle: { paddingBottom: 8 },
    tabBarLabel: ({ focused, children }: { focused: boolean; children: string }) => (
      <Text
        style={{
          fontSize: 11,
          fontWeight: '600',
          color: focused ? '#0B120D' : '#71717a',
        }}
      >
        {children}
      </Text>
    ),
  },
});

// Tab rail: Feed / Scan / Profile / History. The 5th slot is reserved for a
// later group and ships hidden via href: null.
export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, ...WEB_TAB_OPTIONS }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Feed',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="list" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Scan',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="scan-circle-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="time-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="reserved"
        options={{
          href: null,
          tabBarIcon: () => null,
        }}
      />
    </Tabs>
  );
}
