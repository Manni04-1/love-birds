import type { ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, T } from '@/components/ui';
import { reportProblem } from '@/lib/crash-reports';
import { space, useColors } from '@/lib/theme';

/**
 * Shown in place of screens that broke, instead of the app closing. What went wrong is noted
 * for Settings > Problem reports.
 */
export function Oops({ error, retry }: ErrorBoundaryProps) {
  const c = useColors();
  useEffect(() => {
    reportProblem('Screen broke', error);
    // In case it broke before the opening animation could hide the splash screen.
    SplashScreen.hideAsync().catch(() => {});
  }, [error]);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page, justifyContent: 'center', padding: space.xl }}>
      <View style={{ gap: space.md, alignItems: 'center' }}>
        <T style={{ fontSize: 44, lineHeight: 54 }}>🐾</T>
        <T variant="strong" style={{ fontSize: 20, textAlign: 'center' }}>
          Something went wrong here
        </T>
        <T muted style={{ textAlign: 'center' }}>
          {`It's been noted in Settings > Problem reports. Tap below to carry on where you were.`}
        </T>
        <Button title="Try again" onPress={retry} style={{ alignSelf: 'stretch', marginTop: space.sm }} />
      </View>
    </SafeAreaView>
  );
}
