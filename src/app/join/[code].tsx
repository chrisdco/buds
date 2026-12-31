import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

import { isTerminalJoinError, joinErrorMessage } from "@/lib/joinErrors";
import { Button, LoadingView, Screen, TextField, Title } from "@/components/ui";

import { fontFamily } from "@/constants/fonts";
import { activeRefFrom, setActiveRoom } from "@/lib/activeRoom";
import { CODE_LENGTH, normalizeCode } from "@/lib/ids";
import { roomsRpc } from "@/services/rpc/rooms";
import { useSessionStore } from "@/stores/sessionStore";
import type { MemberRole, RpcError } from "@/types/contracts";
import { makeStyles } from "@/theme";

// Deep-link target: buds://join/CODE (QR codes and shared invites land here).
export default function DeepLinkJoinScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { code: rawCode, watch } = useLocalSearchParams<{ code: string; watch?: string }>();
  // A "Share live" link: they came to follow someone, not to be on the map.
  const joinAs: MemberRole = watch === "1" ? "spectator" : "traveler";
  const ready = useSessionStore((s) => s.ready);
  // An invite is often the first thing someone opens: ask who they are, so
  // the group doesn't get an "Anonymous". Typed here, saved on Join.
  const displayName = useSessionStore((s) => s.displayName);
  const [nameDraft, setNameDraft] = useState("");
  // Kept with its code, so a new invite never shows the last one's error.
  const [failure, setFailure] = useState<{ code: string; error: RpcError } | null>(null);
  const [retryBusy, setRetryBusy] = useState(false);
  // Keyed by code (not a plain boolean) so a second invite link opened over
  // this screen attempts its own join instead of being swallowed.
  const attemptedCode = useRef<string | null>(null);

  // expo-router can hand back string[] on remounts/dupes — never let that
  // reach normalizeCode (which would throw on .toUpperCase).
  const raw = Array.isArray(rawCode) ? (rawCode[0] ?? "") : (rawCode ?? "");
  const code = normalizeCode(raw);
  const codeValid = code.length === CODE_LENGTH;

  const needsName = ready && codeValid && displayName.trim().length === 0;

  const join = useCallback(
    async (role: MemberRole) => {
      // Opened with no connection there's no identity yet: get one first.
      if (!useSessionStore.getState().userId) await useSessionStore.getState().init();
      const name = useSessionStore.getState().displayName.trim() || "Anonymous";
      const result = await roomsRpc.joinRoom({ code, displayName: name, role });
      // Another invite was opened meanwhile: that one decides.
      if (attemptedCode.current !== code) return;
      if (result.ok) {
        setActiveRoom(activeRefFrom(result.room, result.member));
        router.replace(`/room/${result.room.id}`);
      } else {
        setFailure({ code, error: result.error });
      }
    },
    [code, router],
  );

  useEffect(() => {
    if (!ready || needsName || attemptedCode.current === code) return;
    attemptedCode.current = code;
    // Malformed links (buds://join/!!!) normalize to empty/short — skip the
    // join and let the render path show a typed error (no spinner forever,
    // no setState-in-effect).
    if (!codeValid) return;
    // Deferred: join() sets state, which an effect must not do in its body.
    void Promise.resolve().then(() => join(joinAs));
  }, [ready, needsName, code, codeValid, join, joinAs]);

  const again = (role: MemberRole) => {
    if (retryBusy) return;
    setRetryBusy(true);
    void join(role).finally(() => setRetryBusy(false));
  };

  // RPC failure, or a malformed invite link once the session is ready.
  const shownError: RpcError | null =
    failure?.code === code ? failure.error : ready && !codeValid ? "bad_code" : null;
  // Full has its own way in below; the rest of these can work a moment later.
  const canRetry = shownError != null && shownError !== "room_full" && !isTerminalJoinError(shownError);

  return (
    <Screen>
      <View style={styles.center}>
        {needsName && (
          <>
            <Title>Your name</Title>
            <Text style={styles.nameHint}>{watch === "1" ? "So they know who is watching. You don't share your location." : "Your buds see it on the map."}</Text>
            <TextField
              value={nameDraft}
              onChangeText={setNameDraft}
              placeholder="Your name"
              maxLength={24}
              autoCapitalize="words"
              autoFocus
              accessibilityLabel="Your name"
              testID="deeplink-join-name"
            />
            <View style={styles.nameBtn}>
              <Button
                label={watch === "1" ? "Watch" : "Join trip"}
                disabled={nameDraft.trim().length === 0}
                testID="deeplink-join-submit"
                onPress={() => useSessionStore.getState().setDisplayName(nameDraft.trim())}
              />
            </View>
          </>
        )}
        {!needsName && !shownError && <LoadingView label={`Joining ${code}…`} />}
        {shownError && <Title>{"Couldn't join"}</Title>}
        {shownError && (
          <>
            <Text style={styles.error}>{joinErrorMessage(shownError)}</Text>
            {canRetry && (
              <Button label="Try again" busy={retryBusy} testID="deeplink-join-retry" onPress={() => again(joinAs)} />
            )}
            {shownError === "room_full" && (
              <Button
                label="Join as spectator"
                busy={retryBusy}
                testID="deeplink-join-spectator"
                onPress={() => again("spectator")}
              />
            )}
            <Button label="Enter a code manually" variant="ghost" onPress={() => router.replace("/join")} />
            <Button label="Home" variant="ghost" onPress={() => router.replace("/")} />
          </>
        )}
      </View>
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  center: { flex: 1, justifyContent: "center" },
  nameHint: { color: colors.textDim, fontSize: 15, fontFamily: fontFamily.regular, marginTop: 4, marginBottom: 16 },
  nameBtn: { marginTop: 16 },
  error: {
    color: colors.dangerText,
    fontSize: 15,
    fontFamily: fontFamily.regular,
    marginTop: 8,
    marginBottom: 12,
  },
}));
