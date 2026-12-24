import { Tabs } from 'expo-router/js-tabs';

/** The five tabs without a tab bar of their own: on a computer the shell (shell.web.tsx) has the menu. */
export function AppTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: 'transparent' } }} tabBar={() => null}>
      <Tabs.Screen name="index" options={{ title: 'Love Birds' }} />
      <Tabs.Screen name="calendar" options={{ title: 'Love Birds' }} />
      <Tabs.Screen name="chat" options={{ title: 'Love Birds' }} />
      <Tabs.Screen name="together" options={{ title: 'Love Birds' }} />
      <Tabs.Screen name="memories" options={{ title: 'Love Birds' }} />
    </Tabs>
  );
}
