import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import { useNavigationContainerRef, usePathname, useRouter, DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from "expo-router";
import Stack from "expo-router/stack";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { Asset } from "expo-asset";
import { ObserveInteractiveMarker, ObserveRoot } from "expo-observe";
import type { ErrorBoundaryProps } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

// Side-effect import: registers the headless background-location task at module
// scope so the OS can run it when the app is backgrounded (required placement).
import "@/services/location/backgroundTask";

import { appFonts, fontFamily } from "@/constants/fonts";
import { createHref } from "@/features/create/flows";

import { LaunchScreen } from "@/components/LaunchScreen";
import { LoadingView } from "@/components/ui";
import { ConfirmSheet } from "@/features/room/ConfirmSheet";
import { Toasts } from "@/features/room/Toasts";
import { startMemoryWidget } from "@/features/widgets/memory";
import { startWidgets } from "@/features/widgets/post";
import { loadAppConfig, loadSavedConfig } from "@/lib/appConfig";
import { initMonitoring, registerNavigation, reportError, withMonitoring } from "@/lib/monitoring";
import { supabaseConfigured } from "@/lib/supabaseClient";
import { placeCreateParams } from "@/lib/tripPresets";
import { getPlannedTrips } from "@/lib/planned";
import { setupNotifications } from "@/services/notifications";
import { pushHref, registerForPush } from "@/services/push";
import { syncMyFace } from "@/features/faces/myFace";
import { useFacesStore } from "@/stores/facesStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { startPhotos } from "@/stores/photosStore";
import { usePlacesStore } from "@/stores/placesStore";
import { usePlannedStore } from "@/stores/plannedStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useThemeStore } from "@/stores/themeStore";
import { useVariantsStore } from "@/lib/variants";
import { ThemeProvider, makeStyles, useColors, useScheme } from "@/theme";

initMonitoring();
void SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const navRef = useNavigationContainerRef();
  useEffect(() => registerNavigation(navRef), [navRef]);
  return <ThemeProvider>{supabaseConfigured ? <AppRoot /> : <MissingConfig />}</ThemeProvider>;
}

export default withMonitoring(ObserveRoot.wrap(RootLayout));

/**
 * Last-resort screen for a render crash anywhere in the app (expo-router
 * renders this in place of the layout). The error goes to Sentry; the user
 * gets a way back instead of a white screen.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const styles = useStyles();
  useEffect(() => {
    reportError(error, { where: "root-boundary" });
    SplashScreen.hideAsync().catch(() => {});
  }, [error]);
  return (
    <View style={styles.loading}>
      <Text style={styles.configTitle}>Something went wrong</Text>
      <Text style={styles.configBody}>Buds hit an unexpected problem. Try again, or restart the app if it keeps happening.</Text>
      <Pressable accessibilityRole="button" onPress={() => void retry()} style={styles.retry}>
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

/**
 * Build without backend config: say so on screen instead of crashing.
 * Nothing else mounts (session init would only fail against a placeholder).
 */
function MissingConfig() {
  const styles = useStyles();
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <View style={styles.loading}>
      <StatusBar style={useScheme() === "dark" ? "light" : "dark"} />
      <Text style={styles.configTitle}>This build isn&apos;t configured</Text>
      <Text style={styles.configBody}>
        It was built without the Supabase URL and key. Set EXPO_PUBLIC_SUPABASE_URL and
        EXPO_PUBLIC_SUPABASE_ANON_KEY for this build profile, then rebuild.
      </Text>
    </View>
  );
}

/**
 * "Reminder set", "New identity issued": said on whichever screen you land.
 * The room's map places its own toasts under its banners.
 */
const TAB_PATHS = new Set(["/", "/trips", "/profile"]);
const ABOVE_TAB_BAR = 92;

function AppToasts() {
  const { top, bottom } = useSafeAreaInsets();
  const path = usePathname();
  if (/^\/room\/[^/]+$/.test(path)) return null;
  // Home starts with the search box: messages sit above the tab bar there.
  if (TAB_PATHS.has(path)) return <Toasts key="tabs" bottomOffset={bottom + ABOVE_TAB_BAR} />;
  return <Toasts key="top" topOffset={top + 8} />;
}

/** From the app being ready to the launch being over: the hand-over plus Home's first paint. */
const SETTLE_MS = 1000;

function AppRoot() {
  const styles = useStyles();
  const colors = useColors();
  const scheme = useScheme();
  const sessionReady = useSessionStore((s) => s.ready);
  const themeReady = useThemeStore((s) => s.ready);
  const ready = sessionReady && themeReady;
  const router = useRouter();
  const [fontsLoaded, fontError] = useFonts(appFonts);
  useEffect(() => {
    if (fontError) reportError(fontError, { where: "fonts" });
  }, [fontError]);

  useEffect(() => {
    void useSessionStore.getState().init();
    void useThemeStore.getState().hydrate();
    void useVariantsStore.getState().load();
    void loadSavedConfig();
    void setupNotifications();
    // Resident recents: load once so tab screens paint rows on first commit
    // instead of empty-then-populated on every focus.
    void useRecentsStore.getState().refresh();
    void usePlacesStore.getState().refresh();
    void usePlannedStore.getState().refresh();
  }, []);

  // Everything Home doesn't need waits until it's on screen. The first
  // network call alone makes Android load its whole web engine (React Native
  // keeps cookies there), in the middle of the launch if it's made earlier.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!settled) return;
    void loadAppConfig();
    // Decode every bundled illustration bitmap now (fire-and-forget, after
    // the launch): by the time any tab mounts its art, the pixels are
    // cached and each screen paints complete in a single commit — no
    // placeholder-then-pop like deferred mounting would cause.
    void Asset.loadAsync([
      require("../../assets/illustrations/destination.png"),
      require("../../assets/illustrations/order-ride.png"),
      require("../../assets/illustrations/travel-together.png"),
      require("../../assets/illustrations/share-location.png"),
      require("../../assets/illustrations/location-search.png"),
      require("../../assets/illustrations/destination-light.png"),
      require("../../assets/illustrations/order-ride-light.png"),
      require("../../assets/illustrations/travel-together-light.png"),
      require("../../assets/illustrations/share-location-light.png"),
      require("../../assets/illustrations/location-search-light.png"),
    ]).catch(() => {});
  }, [settled]);

  // The home screen widgets follow the lists above between trips; the room
  // session feeds them during one.
  useEffect(() => (settled ? startWidgets() : undefined), [settled]);
  useEffect(() => (settled ? startMemoryWidget() : undefined), [settled]);

  // Trip photos still on their way up carry on from where they were.
  useEffect(() => startPhotos(), []);

  // Root window color follows the theme, so keyboard and sheet transitions
  // never flash the other scheme behind the React tree.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
  }, [colors.bg]);

  // Navigation theme pins native surfaces (headers, modal backdrops) to
  // the app scheme; the card background is our canvas.
  const navTheme = useMemo(() => {
    const base = scheme === "dark" ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: colors.bg, card: colors.bg, text: colors.text } };
  }, [scheme, colors]);

  // The launch screen holds until fonts, theme and session are ready: first
  // paint must already be Inter, never a system-font flash. LaunchScreen
  // then lifts it. If a readiness gate stalls, lift it anyway after 10 s and
  // skip the hand-over: the spinner is already showing.
  // A font that can't load (full storage) must not lock anyone out.
  const appReady = ready && (fontsLoaded || fontError != null);
  useEffect(() => {
    if (!appReady) return;
    const t = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [appReady]);
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (appReady) return;
    const watchdog = setTimeout(() => {
      setStalled(true);
      SplashScreen.hideAsync().catch((e) => {
        console.warn("splash watchdog hide failed", e);
      });
    }, 10000);
    return () => clearTimeout(watchdog);
  }, [appReady]);

  // Push: tell the server where this phone is. Again when the app comes back,
  // since notifications may have been allowed meanwhile; it's a no-op after
  // the first success.
  const userId = useSessionStore((s) => s.userId);
  useEffect(() => {
    if (!settled || !userId) return;
    void registerForPush(userId);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void registerForPush(userId);
    });
    return () => sub.remove();
  }, [settled, userId]);

  // Your face goes to the server when you pick one, or on the next look at
  // the app if there was no signal; that's also when others' are checked.
  const avatar = useSessionStore((s) => s.avatar);
  const photo = useSessionStore((s) => s.photo);
  useEffect(() => {
    if (!settled || !userId) return;
    void syncMyFace();
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void syncMyFace();
      useFacesStore.getState().recheck();
    });
    return () => sub.remove();
  }, [settled, userId, avatar, photo]);

  // Taps on a push (an invite, an SOS) go straight there.
  // Planned-trip reminder taps ("Later"): cold or warm, they land on
  // create with the destination prefilled — the room flow takes it over.
  // Gated on readiness: the Stack (and so the router) only mounts once
  // fonts + session are ready, and pushing before that is dropped. The
  // live listener misses the tap that cold-launched the app, so the last
  // response is replayed once; the identifier ref dedupes the two paths.
  const handledResponse = useRef<string | null>(null);
  const openFromResponse = useCallback(
    (response: Notifications.NotificationResponse) => {
      const responseId = response.notification.request.identifier;
      if (handledResponse.current === responseId) return;
      handledResponse.current = responseId;
      const href = pushHref(response.notification.request.content.data);
      if (href) {
        router.push(href);
        return;
      }
      const plannedId = response.notification.request.content.data?.plannedId;
      if (typeof plannedId !== "string") return;
      void (async () => {
        const trips = await getPlannedTrips();
        const trip = trips.find((t) => t.id === plannedId);
        if (!trip) return;
        router.push(createHref({ ...placeCreateParams(trip.place), plan: trip.id }));
      })();
    },
    [router],
  );
  useEffect(() => {
    if (!appReady) return;
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      openFromResponse(last);
      Notifications.clearLastNotificationResponse();
    }
    const sub = Notifications.addNotificationResponseReceivedListener(openFromResponse);
    return () => sub.remove();
  }, [appReady, openFromResponse]);

  return (
    <View style={styles.root}>
      {appReady ? (
        <GestureHandlerRootView style={styles.flex}>
          <SafeAreaProvider>
            <NavThemeProvider value={navTheme}>
              <StatusBar style={scheme === "dark" ? "light" : "dark"} />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.bg },
                }}
              />
              {/* Native confirm dialogs shared by every screen: location priming on
              home, identity/wipe in settings, leave/end/kick in rooms. Must live
              here — requestConfirm() callers outside the room layout (home,
              settings) would otherwise await a sheet that never renders. */}
              <ConfirmSheet />
              <AppToasts />
              {/* First interactive frame for Observe's startup TTI. */}
              <ObserveInteractiveMarker />
            </NavThemeProvider>
          </SafeAreaProvider>
        </GestureHandlerRootView>
      ) : (
        <View style={styles.loading}>
          <LoadingView plain />
        </View>
      )}
      {/* Outside the switch above: it has to be painted, under the system's
          launch screen, before the app is ready to take over. */}
      {!stalled && <LaunchScreen ready={appReady} />}
    </View>
  );
}

const useStyles = makeStyles((colors, ts) => ({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  loading: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  configTitle: { ...ts.section, textAlign: "center", marginBottom: 12 },
  configBody: { ...ts.body, color: colors.textDim, textAlign: "center" },
  retry: {
    marginTop: 24,
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 24,
    backgroundColor: colors.text,
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: { ...ts.body, color: colors.bg, fontFamily: fontFamily.semiBold },
}));
