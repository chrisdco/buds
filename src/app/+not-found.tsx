import { useRouter } from "expo-router";
import { Text, View } from "react-native";

import { Pair } from "@/components/Pair";
import { StickyFooter } from "@/components/layout";
import { Button, Screen } from "@/components/ui";
import { space } from "@/constants/theme";
import { makeStyles, useTypeScale } from "@/theme";

// Any address Buds doesn't know: a mistyped link, or one from a newer
// version. Says what to do next instead of showing the path.
export default function NotFoundScreen() {
  const styles = useStyles();
  const ts = useTypeScale();
  const router = useRouter();
  return (
    <Screen>
      <View style={styles.center} testID="not-found">
        <Pair pose="searching" size={72} />
        <Text style={[ts.section, styles.text]} accessibilityRole="header">
          {"This link doesn't go anywhere"}
        </Text>
        <Text style={[ts.rowSub, styles.text]}>
          Ask your friend to send it again, or type the trip code yourself.
        </Text>
      </View>
      <StickyFooter>
        <Button label="Enter a code" testID="not-found-join" onPress={() => router.replace("/join")} />
        <Button label="Go to Home" variant="ghost" testID="not-found-home" onPress={() => router.replace("/")} />
      </StickyFooter>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.sm },
  text: { textAlign: "center" },
}));
