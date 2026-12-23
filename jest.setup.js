// jest.mock factories run before imports resolve, so they must use require.
/* eslint-disable @typescript-eslint/no-require-imports */

// Provide dummy Supabase env so modules that import the client load under test.
// No test hits the network; these are placeholders only.
process.env.EXPO_PUBLIC_SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || "https://example.supabase.co";
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "dummy-anon-key";

// Reanimated 4 runs on the worklets runtime, which is native: its JS mock
// lets components with entering/exiting animations render under Jest.
jest.mock("react-native-worklets", () => require("react-native-worklets/src/mock"));
// AsyncStorage's in-memory mock (tests that need specific behaviour still
// override it with their own jest.mock).
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
// Reanimated's own mock everywhere: the real module can't load under Jest
// (its JS fallback throws on CSS animations). expo-router's renderRouter
// swaps in "react-native-reanimated/mock" directly, so the gap is filled
// there: the mock has cubicBezier only under Easing, and ui.tsx imports it
// top-level.
// Reanimated 4.7's mock loads the real entry, whose native initializer
// registers a CSS event handler that the JS-only module rejects under Jest.
// Nothing in tests needs that setup.
jest.mock("react-native-reanimated/src/initializers", () => ({ initializeReanimatedModule: () => {} }));
jest.mock("react-native-reanimated/mock", () => ({
  ...jest.requireActual("react-native-reanimated/mock"),
  cubicBezier: () => "ease",
}));
jest.mock("react-native-reanimated", () => require("react-native-reanimated/mock"));
// Under Jest, expo-notifications' native modules hand back subscriptions
// without remove(): stub what subscribes.
jest.mock("expo-notifications", () => ({
  ...jest.requireActual("expo-notifications"),
  setNotificationHandler: () => {},
  addNotificationResponseReceivedListener: () => ({ remove: () => {} }),
  addNotificationReceivedListener: () => ({ remove: () => {} }),
}));
// MapLibre ships untranspiled TS and needs its native view: stand in a plain
// View for every component (Map, Camera, Layer, Marker...) and no-op
// managers, so screens that import the map can render in component tests.
// What the map draws is checked on a device, not here.
jest.mock("@maplibre/maplibre-react-native", () => {
  const React = require("react");
  const { View } = require("react-native");
  const Stub = React.forwardRef(function MapStub(props, ref) {
    React.useImperativeHandle(ref, () => new Proxy({}, { get: () => () => Promise.resolve(null) }));
    return React.createElement(View, { testID: props.testID }, props.children);
  });
  const managers = new Proxy({}, { get: () => () => Promise.resolve(null) });
  return new Proxy(
    { __esModule: true, OfflineManager: managers, LocationManager: managers },
    { get: (t, key) => (key in t ? t[key] : Stub) },
  );
});

// EAS Observe's native metrics module isn't in Jest: render the app as is,
// record nothing.
jest.mock("expo-observe", () => ({
  __esModule: true,
  Observe: { configure: () => {}, logEvent: () => {}, reportError: () => {} },
  ObserveRoot: { wrap: (component) => component },
  ObserveInteractiveMarker: () => null,
}));

// Sentry 8 ships ES modules Jest doesn't transform, and tests never report:
// stand in the calls monitoring.ts makes.
jest.mock("@sentry/react-native", () => ({
  __esModule: true,
  init: () => {},
  wrap: (component) => component,
  withScope: (fn) => fn({ setExtras: () => {} }),
  captureException: () => {},
  setTag: () => {},
  reactNavigationIntegration: () => ({ registerNavigationContainer: () => {} }),
  reactNativeTracingIntegration: () => ({}),
}));
// The microphone and speaker are native, and expo-audio reaches for them on
// import. Tests of hold to talk mock features/talk/audio itself.
jest.mock("expo-audio", () => ({
  AudioModule: { AudioRecorder: class {} },
  createAudioPlayer: () => ({ addListener: () => ({ remove: () => {} }), play: () => {}, remove: () => {} }),
  getRecordingPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
  requestRecordingPermissionsAsync: async () => ({ granted: false, canAskAgain: true }),
  setAudioModeAsync: async () => {},
}));
