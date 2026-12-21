import { Easing, FadeIn, FadeOut } from "react-native-reanimated";

// Status banners at the top of the map come and go on their own, so they
// only fade: no travel, short, a touch faster out. Module scope so the
// builders aren't rebuilt per render. Reduced motion skips them (default).
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const BANNER_IN = FadeIn.duration(180).easing(EASE_OUT);
export const BANNER_OUT = FadeOut.duration(140).easing(EASE_OUT);
