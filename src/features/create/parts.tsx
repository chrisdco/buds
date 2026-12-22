import * as Location from "expo-location";
import { useFocusEffect, useRouter } from "expo-router";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Keyboard, Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native";

import { PressScale } from "@/components/PressScale";
import { fitWidth } from "@/components/illustrations/scene";
import { ListRow, StickyFooter } from "@/components/layout";
import { AppSymbol, icons } from "@/components/Symbol";
import { Button, Chip, ErrorText, Segmented, TextField } from "@/components/ui";
import { radius, space } from "@/constants/theme";
import { TripIcon, TripIconPicker } from "@/features/trips/TripIcon";
import { usePlacesStore } from "@/stores/placesStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { makeStyles, useColors, useTypeScale } from "@/theme";

import type { CreateFlow } from "./flows";
import type { CreateForm, Dest } from "./useCreateForm";

// Building blocks for the per-mode create screens. A flow screen reads as:
// hero (what this trip does) → the mode's own questions → trip name →
// Options (rarely changed) → one pinned CTA that names the trip.

const HERO_ART = 96;

/** Lets a section that opens in place bring itself into view. */
const RevealContext = createContext<() => void>(() => {});

export function FlowHero({ flow }: { flow: CreateFlow }) {
  const styles = useStyles();
  const ts = useTypeScale();
  const Art = flow.art;
  const box = HERO_ART * 0.82;
  return (
    <View style={styles.hero}>
      <View style={styles.heroArt}>
        <Art width={fitWidth(Art, box, box)} />
      </View>
      <Text style={[ts.body, styles.heroText]} testID="create-how">
        {flow.how}
      </Text>
    </View>
  );
}

/** A titled question with an optional caption under it. */
export function Question({
  title,
  caption,
  children,
  testID,
}: {
  title: string;
  caption?: string | null;
  children: ReactNode;
  testID?: string;
}) {
  const styles = useStyles();
  const ts = useTypeScale();
  return (
    <View style={styles.question} testID={testID}>
      <Text style={[ts.rowTitle, styles.questionTitle]} accessibilityRole="header">
        {title}
      </Text>
      {children}
      {caption ? <Text style={[ts.meta, styles.caption]}>{caption}</Text> : null}
    </View>
  );
}

/**
 * Segmented choice whose caption explains the selected option in plain
 * words ("Anywhere around the venue"), so numbers never stand alone.
 */
export function Choice<T extends string>({
  title,
  options,
  value,
  onChange,
  testID,
}: {
  title: string;
  options: readonly { value: T; label: string; caption: string }[];
  value: T;
  onChange: (v: T) => void;
  testID: string;
}) {
  const caption = options.find((o) => o.value === value)?.caption ?? null;
  return (
    <Question title={title} caption={caption}>
      <Segmented options={options} value={value} onChange={onChange} testID={testID} />
    </Question>
  );
}

export function NameFields({ form, namePlaceholder }: { form: CreateForm; namePlaceholder: string }) {
  const styles = useStyles();
  const ts = useTypeScale();
  const [picking, setPicking] = useState(false);
  return (
    <>
      {form.askName && (
        <Question title="Your name" caption="Your buds see this name.">
          <TextField
            value={form.displayName}
            onChangeText={(t) => useSessionStore.getState().setDisplayName(t)}
            placeholder="Your name"
            maxLength={24}
            autoCapitalize="words"
            accessibilityLabel="Your name"
            testID="create-your-name"
          />
        </Question>
      )}
      <Question title="Trip name">
        <View style={styles.nameRow}>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Trip icon"
            accessibilityHint="Pick an emoji for this trip"
            accessibilityState={{ expanded: picking }}
            testID="create-icon"
            hitSlop={4}
            onPress={() => {
              Keyboard.dismiss();
              setPicking((p) => !p);
            }}
          >
            <TripIcon emoji={form.emoji} mode={form.mode} />
          </PressScale>
          <TextField
            value={form.name}
            onChangeText={form.setName}
            maxLength={60}
            placeholder={namePlaceholder}
            returnKeyType="done"
            accessibilityLabel="Trip name"
            testID="create-name"
            style={styles.nameField}
          />
        </View>
        {picking && (
          <View style={styles.picker}>
            <TripIconPicker
              value={form.emoji}
              mode={form.mode}
              onChange={(e) => {
                form.setEmoji(e);
                setPicking(false);
              }}
            />
          </View>
        )}
        <Text style={[ts.meta, styles.caption]}>
          {picking ? "Everyone in the trip sees this icon." : "On the invite and the map. Tap the icon to change it."}
        </Text>
      </Question>
    </>
  );
}

async function myPosition(): Promise<{ lat: number; lng: number } | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const fresh = await Promise.race([
      // High, so GPS counts too: Balanced waits on Wi-Fi and cell only.
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000)),
    ]);
    const fix = fresh ?? (await Location.getLastKnownPositionAsync());
    return fix ? { lat: fix.coords.latitude, lng: fix.coords.longitude } : null;
  } catch {
    return null;
  }
}

/**
 * "Where to?" for a flow: the chosen place as a row (change / remove), or
 * the ways to choose one: search, your saved and recent places as one-tap
 * chips, and your own spot. Search hands the place back via the store.
 */
export function DestinationPicker({
  form,
  title,
  optionalNote,
  meetHere = false,
}: {
  form: CreateForm;
  title: string;
  /** Offer "My location": only where the pin is a meeting point. */
  meetHere?: boolean;
  /** Shown when nothing is picked: why it's fine to skip. */
  optionalNote: string;
}) {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const router = useRouter();
  const saved = usePlacesStore((s) => s.saved);
  const recents = usePlacesStore((s) => s.recents);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (usePlacesStore.getState().recents === null) void usePlacesStore.getState().refresh();
      const pick = useUiStore.getState().createPick;
      if (pick) {
        useUiStore.getState().setCreatePick(null);
        form.setDest(pick);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const quick: { key: string; label: string; dest: Dest }[] = [];
  if (saved.home) quick.push({ key: "home", label: "Home", dest: { ...saved.home, label: "Home" } });
  if (saved.work) quick.push({ key: "work", label: "Work", dest: { ...saved.work, label: "Work" } });
  for (const r of recents ?? []) {
    if (quick.length >= 4) break;
    if (quick.some((q) => q.dest.lat === r.lat && q.dest.lng === r.lng)) continue;
    quick.push({ key: `recent-${quick.length}`, label: r.name, dest: { lat: r.lat, lng: r.lng, label: r.name } });
  }

  const pinMine = async () => {
    setLocating(true);
    setLocError(null);
    const at = await myPosition();
    setLocating(false);
    if (!at) {
      setLocError("Couldn't get your location. Search for the place instead.");
      return;
    }
    const who = form.displayName.trim();
    form.setDest({ ...at, label: who ? `${who}'s spot` : "My spot", own: true });
  };

  return (
    <Question title={title} testID="create-dest">
      {form.dest ? (
        <View style={styles.destCard}>
          <ListRow
            icon={icons.pin}
            title={form.dest.label}
            sub={form.dest.own ? "Where you are now" : "Adjust on the map later"}
            testID="create-dest-chosen"
            trailing={
              <View style={styles.destActions}>
                <Pressable
                  style={({ pressed }) => [styles.textBtn, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Change destination ${form.dest.label}`}
                  testID="create-dest-change"
                  hitSlop={8}
                  onPress={() => router.push({ pathname: "/search", params: { pick: "1", title } })}
                >
                  <Text style={styles.textBtnLabel}>Change</Text>
                </Pressable>
                <PressScale
                  style={styles.iconBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove destination ${form.dest.label}`}
                  testID="create-dest-clear"
                  hitSlop={8}
                  onPress={() => form.setDest(undefined)}
                >
                  <AppSymbol name={icons.close} fallback={icons.close.fallback} size={20} tintColor={colors.textDim} />
                </PressScale>
              </View>
            }
          />
        </View>
      ) : (
        <>
          <Pressable
            style={({ pressed }) => [styles.searchBox, pressed && styles.pressed]}
            accessibilityRole="search"
            accessibilityLabel="Search places"
            testID="create-dest-search"
            onPress={() => router.push({ pathname: "/search", params: { pick: "1", title } })}
          >
            <AppSymbol name={icons.search} fallback={icons.search.fallback} size={20} tintColor={colors.text} />
            <Text style={styles.searchText}>Search places</Text>
          </Pressable>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickRow}
            keyboardShouldPersistTaps="handled"
          >
            {meetHere && (
              <Chip
                label={locating ? "Locating…" : "My location"}
                selected={false}
                testID="create-dest-mine"
                a11yLabel="Meet at my location"
                onPress={() => void pinMine()}
              />
            )}
            {quick.map((q) => (
              <Chip
                key={q.key}
                label={q.label.length > 22 ? `${q.label.slice(0, 21)}…` : q.label}
                selected={false}
                testID={`create-dest-${q.key}`}
                a11yLabel={`Go to ${q.label}`}
                onPress={() => form.setDest(q.dest)}
              />
            ))}
          </ScrollView>
          <ErrorText>{locError}</ErrorText>
          <Text style={[ts.meta, styles.caption]}>{optionalNote}</Text>
        </>
      )}
    </Question>
  );
}

const HOUR_OPTIONS: { label: string; hours: number | null }[] = [
  { label: "1h", hours: 1 },
  { label: "4h", hours: 4 },
  { label: "12h", hours: 12 },
  { label: "24h", hours: 24 },
  { label: "No limit", hours: null },
];

export const endsLabel = (hours: number | null) => (hours == null ? "no end time" : `ends in ${hours}h`);

/**
 * Settings people rarely change, behind one row that states the current
 * values. Opens in place; nothing here is required.
 */
export function MoreOptions({
  form,
  travelers = true,
  hourOptions = HOUR_OPTIONS,
}: {
  form: CreateForm;
  travelers?: boolean;
  /** Events offer longer runs (features/event). */
  hourOptions?: { label: string; hours: number | null }[];
}) {
  const styles = useStyles();
  const colors = useColors();
  const ts = useTypeScale();
  const [open, setOpen] = useState(false);
  const reveal = useContext(RevealContext);
  const summary = [travelers ? `Up to ${form.limit} sharing` : null, endsLabel(form.hours)]
    .filter(Boolean)
    .join(" · ");
  return (
    <View style={styles.more}>
      <Pressable
        style={({ pressed }) => [styles.moreRow, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Options: ${summary}`}
        testID="create-options"
        onPress={() => {
          if (!open) setTimeout(reveal, 50);
          setOpen(!open);
        }}
      >
        <View style={styles.moreText}>
          <Text style={ts.rowTitle}>Options</Text>
          <Text style={ts.rowSub} numberOfLines={1}>
            {summary.charAt(0).toUpperCase() + summary.slice(1)}
          </Text>
        </View>
        <AppSymbol
          name={open ? icons.collapse : icons.expand}
          fallback={(open ? icons.collapse : icons.expand).fallback}
          size={22}
          tintColor={colors.text}
        />
      </Pressable>
      {open && (
        <View style={styles.moreBody}>
          {travelers && (
            <View style={styles.settingRow}>
              <View style={styles.settingText}>
                <Text style={ts.rowTitle}>Sharing location</Text>
                <Text style={ts.rowSub}>Up to 10. Anyone else can join to watch.</Text>
              </View>
              <View style={styles.stepper}>
                <StepButton
                  icon={icons.minus}
                  label="Fewer people sharing"
                  testID="create-limit-minus"
                  onPress={() => form.setLimit((v) => Math.max(1, v - 1))}
                />
                <Text style={[ts.value, styles.stepValue]} accessibilityLabel={`${form.limit} sharing`} testID="create-limit-value">
                  {form.limit}
                </Text>
                <StepButton
                  icon={icons.plus}
                  label="More people sharing"
                  testID="create-limit-plus"
                  onPress={() => form.setLimit((v) => Math.min(10, v + 1))}
                />
              </View>
            </View>
          )}
          <Text style={[ts.rowTitle, styles.endsTitle]}>Room ends after</Text>
          <View style={styles.chips}>
            {hourOptions.map((d) => (
              <Chip
                key={d.label}
                label={d.label}
                selected={d.hours === form.hours}
                testID={`create-duration-${d.label.replace(/\s+/g, "").toLowerCase()}`}
                a11yLabel={d.hours == null ? "No end time" : `End after ${d.label}`}
                onPress={() => form.setHours(d.hours)}
              />
            ))}
          </View>
          <Text style={[ts.meta, styles.caption]}>Location sharing stops for everyone when the room ends.</Text>
        </View>
      )}
    </View>
  );
}

function StepButton({
  icon,
  label,
  testID,
  onPress,
}: {
  icon: (typeof icons)["plus" | "minus"];
  label: string;
  testID: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <PressScale
      style={styles.stepBtn}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={8}
      onPress={onPress}
    >
      <AppSymbol name={icon} fallback={icon.fallback} size={18} tintColor={colors.text} />
    </PressScale>
  );
}

/** Scroll body + pinned CTA shared by every flow screen. */
export function FlowBody({
  form,
  flow,
  summary,
  onCreate,
  children,
}: {
  form: CreateForm;
  flow: CreateFlow;
  summary: string;
  onCreate: () => void;
  children: ReactNode;
}) {
  const styles = useStyles();
  const router = useRouter();
  const ts = useTypeScale();
  const scroll = useRef<ScrollViewInstance>(null);
  const reveal = useCallback(() => scroll.current?.scrollToEnd({ animated: true }), []);
  return (
    <>
      <ScrollView
        ref={scroll}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <FlowHero flow={flow} />
        <RevealContext.Provider value={reveal}>{children}</RevealContext.Provider>
        <Pressable
          style={({ pressed }) => [styles.otherModes, pressed && styles.pressed]}
          accessibilityRole="link"
          testID="create-other-modes"
          onPress={() => router.push("/create")}
        >
          <Text style={[ts.rowSub, styles.otherModesText]}>Not quite it? See all trip types</Text>
        </Pressable>
      </ScrollView>
      {/* The error sits by the button: below the fold it read as a dead tap. */}
      <StickyFooter summary={form.error ? null : summary}>
        <ErrorText>{form.error}</ErrorText>
        <Button label={flow.cta} busy={form.busy} testID="create-submit" onPress={onCreate} />
      </StickyFooter>
    </>
  );
}


const useStyles = makeStyles((colors, ts) => ({
  scroll: { flex: 1 },
  pressed: { opacity: 0.7 },
  hero: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.sm },
  heroArt: {
    width: HERO_ART,
    height: HERO_ART,
    borderRadius: HERO_ART / 2,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  heroText: { flex: 1, color: colors.textDim },
  question: { marginTop: space.lg },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.sm + 4 },
  nameField: { flex: 1 },
  picker: { marginTop: space.sm + 4 },
  questionTitle: { marginBottom: space.sm },
  caption: { marginTop: space.sm, color: colors.textDim },
  destCard: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.md },
  destActions: { flexDirection: "row", alignItems: "center" },
  textBtn: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.sm },
  textBtnLabel: { ...ts.rowTitle, color: colors.accentText },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm + 4,
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: space.md + 4,
  },
  searchText: { ...ts.rowTitle, color: colors.textDim },
  quickRow: { paddingTop: space.sm + 4 },
  more: {
    marginTop: space.lg,
    borderTopColor: colors.border,
    borderTopWidth: 1,
  },
  moreRow: { flexDirection: "row", alignItems: "center", minHeight: 64, gap: space.md },
  moreText: { flex: 1, gap: 2 },
  moreBody: { paddingBottom: space.sm },
  settingRow: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56 },
  settingText: { flex: 1, flexShrink: 1, gap: 2 },
  stepper: { flexDirection: "row", alignItems: "center", gap: space.sm },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: { minWidth: 28, textAlign: "center" },
  endsTitle: { marginTop: space.md, marginBottom: space.sm },
  chips: { flexDirection: "row", flexWrap: "wrap" },
  otherModes: { alignSelf: "center", paddingVertical: space.lg, minHeight: 44 },
  otherModesText: { textDecorationLine: "underline" },
}));

/** "What happens next" as numbered steps, for flows with no setup questions. */
export function Steps({ items }: { items: string[] }) {
  const styles = useStepStyles();
  const ts = useTypeScale();
  return (
    <View>
      {items.map((t, i) => (
        <View key={t} style={styles.step}>
          <View style={styles.num}>
            <Text style={[ts.meta, styles.numText]}>{i + 1}</Text>
          </View>
          <Text style={[ts.body, styles.text]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

const useStepStyles = makeStyles((colors) => ({
  step: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44 },
  num: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  numText: { color: colors.text },
  text: { flex: 1 },
}));

/** Arrival radius, shared by flows with a destination everyone reaches. */
export const ARRIVAL_OPTIONS = [
  { value: "30", label: "At the pin", caption: "Within 30 m: right at the door or the table." },
  { value: "75", label: "Close by", caption: "Within 75 m: across the street counts." },
  { value: "200", label: "Same area", caption: "Within 200 m: a park, campus or big venue." },
] as const;
export type ArrivalValue = (typeof ARRIVAL_OPTIONS)[number]["value"];
