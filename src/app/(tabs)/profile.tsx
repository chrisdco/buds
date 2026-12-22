import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { GroupedCard, ListRow, SectionHeader, TabBarClearance } from "@/components/layout";
import { Pair } from "@/components/Pair";
import { PressScale } from "@/components/PressScale";
import { AppSymbol, icons } from "@/components/Symbol";
import { Screen } from "@/components/ui";
import { radius, space } from "@/constants/theme";

import { TabScrollView } from "@/features/nav/TabScrollView";
import { BudsRow } from "@/features/profile/ProfileSections";
import { SelfFace } from "@/features/profile/SelfFace";
import { frequentBuds, tripStats } from "@/lib/tripHistory";
import { usePlacesStore } from "@/stores/placesStore";
import { useRecentsStore } from "@/stores/recentsStore";
import { useSessionStore } from "@/stores/sessionStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

// Profile tab: you, your buds, your places. Laid out like a bud's page
// (bud/[id]) so you and they read as the same kind of thing. Nothing is
// edited here: name and face are on Edit profile, preferences behind the
// gear.
export default function ProfileScreen() {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const router = useRouter();
  const name = useSessionStore((s) => s.displayName).trim();
  const saved = usePlacesStore((s) => s.saved);
  const recents = useRecentsStore((s) => s.recents);
  const buds = frequentBuds(recents ?? []);
  const stats = tripStats(recents ?? []);
  const edit = () => router.push("/edit-profile");

  return (
    <Screen>
      <TabScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.bar}>
          <PressScale
            style={styles.gear}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            testID="profile-settings"
            hitSlop={6}
            onPress={() => router.push("/settings")}
          >
            <AppSymbol name={icons.settings} fallback={icons.settings.fallback} size={22} tintColor={colors.text} />
          </PressScale>
        </View>

        <View style={styles.hero}>
          {/* The button below says the same thing; one stop for screen readers. */}
          <Pressable onPress={edit} accessible={false} testID="profile-avatar">
            <SelfFace size={96} />
          </Pressable>
          <Text style={[ts.display, styles.name]} numberOfLines={2} accessibilityRole="header">
            {name || "Your profile"}
          </Text>
          {/* Blank, not "no trips", until the history has loaded. */}
          <Text style={ts.rowSub}>{recents == null ? " " : summary(stats.trips, stats.buds)}</Text>
          <PressScale
            style={styles.edit}
            accessibilityRole="button"
            accessibilityLabel={name ? "Edit profile" : "Add your name"}
            testID="profile-edit"
            hitSlop={6}
            onPress={edit}
          >
            <Text style={ts.rowTitle}>{name ? "Edit profile" : "Add your name"}</Text>
          </PressScale>
        </View>

        <SectionHeader title="Your buds" />
        {buds.length > 0 ? (
          <BudsRow buds={buds} onSelect={(b) => router.push(`/bud/${b.userId}`)} />
        ) : recents == null ? null : (
          <View style={styles.empty}>
            <Pair pose="waiting" size={34} />
            <Text style={[ts.rowSub, styles.emptyText]}>People you travel with show up here after a trip.</Text>
          </View>
        )}

        <SectionHeader title="Saved places" />
        <GroupedCard>
          <ListRow
            icon={icons.home}
            title="Home"
            sub={saved.home?.name ?? "Add a place"}
            chevron
            divider
            testID="profile-saved-home"
            onPress={() => router.push({ pathname: "/search", params: { save: "home" } })}
          />
          <ListRow
            icon={icons.work}
            title="Work"
            sub={saved.work?.name ?? "Add a place"}
            chevron
            testID="profile-saved-work"
            onPress={() => router.push({ pathname: "/search", params: { save: "work" } })}
          />
        </GroupedCard>

        <TabBarClearance />
      </TabScrollView>
    </Screen>
  );
}

function summary(trips: number, buds: number): string {
  if (trips === 0) return "No trips yet";
  const t = `${trips} ${trips === 1 ? "trip" : "trips"}`;
  return buds === 0 ? t : `${t} with ${buds} ${buds === 1 ? "bud" : "buds"}`;
}

const useStyles = makeStyles((colors) => ({
  bar: { flexDirection: "row", justifyContent: "flex-end", marginTop: space.sm },
  gear: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  hero: { alignItems: "center", gap: space.xs },
  name: { marginTop: space.sm, textAlign: "center" },
  edit: {
    marginTop: space.md,
    minHeight: 44,
    paddingHorizontal: space.lg,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  emptyText: { flex: 1 },
}));
