import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { NunitoSans_400Regular } from '@expo-google-fonts/nunito-sans/400Regular';
import { NunitoSans_600SemiBold } from '@expo-google-fonts/nunito-sans/600SemiBold';
import { NunitoSans_700Bold } from '@expo-google-fonts/nunito-sans/700Bold';
import { NunitoSans_800ExtraBold } from '@expo-google-fonts/nunito-sans/800ExtraBold';
import { Fredoka_400Regular } from '@expo-google-fonts/fredoka/400Regular';
import { Fredoka_500Medium } from '@expo-google-fonts/fredoka/500Medium';
import { Fredoka_600SemiBold } from '@expo-google-fonts/fredoka/600SemiBold';
import { Fredoka_700Bold } from '@expo-google-fonts/fredoka/700Bold';
import { Kalam_700Bold } from '@expo-google-fonts/kalam/700Bold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';

import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AlertHost } from '@/components/alert-host';
import { AppLock } from '@/components/app-lock';
import { CritterMoments } from '@/components/critter-moment';
import { DaybreakHost } from '@/components/daybreak';
import { Intro } from '@/components/intro';
import { Oops } from '@/components/oops';
import { formOptions, screenFrame } from '@/components/screen-frame';
import { Shell } from '@/components/shell';
import { installProblemReports, sendProblemReports } from '@/lib/crash-reports';
import { onComputer } from '@/lib/device';
import { useColorScheme, useSchemeLoaded } from '@/lib/scheme';
import { SessionProvider, useSession } from '@/lib/session';
import { FontNameProvider, isFontName, isThemeName, setCustomFonts, ThemeNameProvider, useColors } from '@/lib/theme';
import { useAppUpdates } from '@/lib/updates';

SplashScreen.preventAutoHideAsync();
installProblemReports();

/** If a screen breaks, say so and offer to try again, instead of the app closing. */
export const ErrorBoundary = Oops;

/** Reloading a page on a computer still leaves the tabs underneath, so Back has somewhere to go. */
export const unstable_settings = onComputer ? { initialRouteName: '(tabs)' } : {};

function Routes() {
  const { ready, session, partner, couple } = useSession();
  const c = useColors();
  useAppUpdates();

  // Sends notes of anything that went wrong last time, once you're signed in.
  const signedInId = session?.user.id;
  const coupleId = couple?.id;
  useEffect(() => {
    if (!signedInId) return;
    const t = setTimeout(() => sendProblemReports(coupleId), 4000);
    return () => clearTimeout(t);
  }, [signedInId, coupleId]);

  // The splash screen hands over to the opening animation (Intro), which fades out once this is ready.
  if (!ready) return null;

  const signedIn = !!session;
  const linked = signedIn && !!partner;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.page } }} screenLayout={screenFrame}>
      {/* Not signed in */}
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>

      {/* Signed in, waiting to link with a partner */}
      <Stack.Protected guard={signedIn && !linked}>
        <Stack.Screen name="link" />
      </Stack.Protected>

      {/* Linked couple */}
      <Stack.Protected guard={linked}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="question" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="new-plan" options={formOptions} />
        <Stack.Screen name="new-memory" options={formOptions} />
        <Stack.Screen name="new-idea" options={formOptions} />
        <Stack.Screen name="matches" />
        <Stack.Screen name="wyr" />
        <Stack.Screen name="quiz" />
        <Stack.Screen name="talk" />
        <Stack.Screen name="checkin" />
        <Stack.Screen name="photo-of-the-day" />
        <Stack.Screen name="letters" />
        <Stack.Screen name="bucket-list" />
        <Stack.Screen name="live" />
        <Stack.Screen name="tonight" />
        <Stack.Screen name="lists" />
        <Stack.Screen name="chat-search" />
        <Stack.Screen name="wishlist" />
        <Stack.Screen name="our-story" />
        <Stack.Screen name="coupons" />
        <Stack.Screen name="love-jar" />
        <Stack.Screen name="trip-fund" />
        <Stack.Screen name="recap" />
        <Stack.Screen name="iou" />
        <Stack.Screen name="soundtrack" />
      </Stack.Protected>
    </Stack>
  );
}

/** Each of you picks your own theme in Settings. */
function Themed({ children }: { children: ReactNode }) {
  const { profile } = useSession();
  const theme = isThemeName(profile?.theme) ? profile.theme : 'rose';
  const font = isFontName(profile?.font) ? profile.font : 'classic';
  return (
    <ThemeNameProvider value={theme}>
      <FontNameProvider value={font}>{children}</FontNameProvider>
    </ThemeNameProvider>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    NunitoSans_400Regular,
    NunitoSans_600SemiBold,
    NunitoSans_700Bold,
    NunitoSans_800ExtraBold,
    Fredoka_400Regular,
    Fredoka_500Medium,
    Fredoka_600SemiBold,
    Fredoka_700Bold,
    Kalam_700Bold,
  });
  // If the fonts can't load, the app carries on with the phone's own font.
  setCustomFonts(fontsLoaded);
  const schemeLoaded = useSchemeLoaded();
  if (!schemeLoaded || (!fontsLoaded && !fontError)) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
        <SessionProvider>
          <Themed>
            <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
            <AppLock>
              <Shell>
                <Routes />
              </Shell>
              <CritterMoments />
            </AppLock>
            <AlertHost />
            <DaybreakHost />
            <Intro />
          </Themed>
        </SessionProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
