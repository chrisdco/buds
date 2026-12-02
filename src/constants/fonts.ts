// One import per weight: the package index would pull in all 18 Inter
// files (~6 MB of APK and OTA assets) when the app uses five.
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { Inter_800ExtraBold } from "@expo-google-fonts/inter/800ExtraBold";

// Inter is the open-source stand-in for UberMove/UberMoveText (same
// grotesque skeleton). Exact family names only — Android cannot synthesize
// weights, so no bare `fontWeight` anywhere in styles (see Focus law).
export const fontFamily = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semiBold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  extraBold: "Inter_800ExtraBold",
  /** Geist Serif (SIL OFL, assets/fonts): headings only, one weight. */
  serif: "GeistSerif_400Regular",
} as const;

export const appFonts = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  GeistSerif_400Regular: require("../../assets/fonts/GeistSerif-Regular.ttf"),
};
