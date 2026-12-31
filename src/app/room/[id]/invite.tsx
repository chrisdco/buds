import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, Share, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";

import { NavHeader, StickyFooter } from "@/components/layout";
import { Button, LoadingView, Screen } from "@/components/ui";
import { radius } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { BudInviteStrip } from "@/features/room/BudInviteStrip";
import { inviteMessage, inviteUrl, watchMessage, whatsappShareUrl } from "@/lib/invite";
import { roomsRpc } from "@/services/rpc/rooms";
import { useRoomStore } from "@/stores/roomStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import { makeStyles } from "@/theme";

export default function InviteScreen() {
  const styles = useStyles();
  const room = useRoomStore((s) => s.room);
  const destRoom = useRoomStore((s) => s.destRoom);
  const destByMember = useRoomStore((s) => s.destByMember);
  const myUserId = useSessionStore((s) => s.userId);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  const copy = (text: string) => {
    void Clipboard.setStringAsync(text);
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1500);
  };

  // Deep-linked before the snapshot arrived: honest loading, not a white screen.
  if (!room) {
    return (
      <Screen>
        <LoadingView label="Loading invite…" />
      </Screen>
    );
  }
  const link = inviteUrl(room.code, room.mode);
  // Where the trip is going, for the first line of the message: the room's
  // pin, or in a convoy the leader's own.
  const dest =
    destRoom?.label ??
    (room.mode === "leader"
      ? (Object.values(destByMember).find((d) => d.created_by === room.leader_id)?.label ?? null)
      : null);
  const message = inviteMessage(room, dest);

  const share = () => void Share.share({ message });
  // Web viewer: for people who won't install. Only the host can turn it on.
  const webView = room.settings.web_view === true;
  const webJoin = room.settings.web_join === true;
  const isHost = room.host_id === myUserId;
  const shareWatch = () => {
    void (async () => {
      if (!webView) {
        const res = await roomsRpc.setMode(room.id, room.mode, { web_view: true });
        if (!res.ok) {
          useUiStore.getState().pushAlerts([
            { id: "web-view-failed", severity: "info", title: "Couldn't turn on watching — try again" },
          ]);
          return;
        }
      }
      void Share.share({ message: watchMessage(room) });
    })();
  };
  // wa.me opens WhatsApp's chat picker, or a web page when it isn't installed.
  const whatsapp = () => void Linking.openURL(whatsappShareUrl(message)).catch(share);

  return (
    <Screen>
      <NavHeader title="Invite your buds" />
      <View style={styles.header}>
        <Text style={styles.sub}>
          {room.mode === "solo" && webView
            ? "Send the link to whoever should follow along. It opens in their browser, and they don't share their location."
            : webJoin
            ? "Send the link to your group. No app needed: friends can join from their browser."
            : "Send the link to your group. Without Buds it opens a page to get the app."}
        </Text>
      </View>

      <View style={styles.qrBox}>
        {/* QR stays pure black-on-white regardless of theme: scanners need
        the contrast, so these two literals are intentionally not tokens. */}
        <QRCode value={link} size={210} backgroundColor="#FFFFFF" color="#0F1115" />
      </View>

      <Text style={styles.code}>{room.code}</Text>
      <Pressable
        onPress={() => copy(link)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Copy invite link"
        testID="invite-copy"
      >
        <Text style={styles.link} numberOfLines={1}>
          {copied ? "Link copied" : `${link.replace(/^https:\/\//, "")}  ·  Copy`}
        </Text>
      </Pressable>
      <Text style={styles.expiry}>
        {room.settings.stop_on_arrival
          ? "Works until you get home"
          : room.expires_at
          ? `Works until ${expiryLabel(room.expires_at)}`
          : "No expiry — works until the host ends the trip"}
      </Text>

      {/* Share live: the invite already is the watch link. */}
      {(webView || isHost) && !(room.mode === "solo" && webView) && (
        <Pressable
          onPress={shareWatch}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityHint={webView ? undefined : "Lets anyone with the link watch the map in a browser"}
          testID="invite-watch"
        >
          <Text style={styles.watch}>
            {webView ? "Share a watch link (no app needed)" : "Let people without Buds watch in a browser"}
          </Text>
        </Pressable>
      )}

      <BudInviteStrip roomId={room.id} />

      <View style={{ flex: 1 }} />
      <StickyFooter>
        <Button label="Send on WhatsApp" testID="invite-whatsapp" onPress={whatsapp} />
        <Button label="More ways to share" variant="ghost" testID="invite-share" onPress={share} />
      </StickyFooter>
    </Screen>
  );
}

const useStyles = makeStyles((colors, ts) => ({
  header: { marginBottom: 18 },
  sub: { ...ts.rowSub, marginTop: 4 },
  qrBox: {
    alignSelf: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: radius.lg,
    padding: 14,
  },
  code: {
    color: colors.text,
    fontSize: 34,
    fontFamily: fontFamily.extraBold,
    letterSpacing: 10,
    fontVariant: ["tabular-nums"],
    textAlign: "center",
    marginTop: 18,
  },
  link: {
    color: colors.textDim,
    fontSize: 13,
    fontFamily: fontFamily.medium,
    textAlign: "center",
    marginTop: 8,
  },
  watch: {
    color: colors.accentText,
    fontSize: 14,
    fontFamily: fontFamily.semiBold,
    textAlign: "center",
    marginTop: 14,
  },
  expiry: {
    color: colors.textDim,
    fontSize: 13,
    fontFamily: fontFamily.regular,
    textAlign: "center",
    marginTop: 6,
    marginBottom: 6,
  },
}));

/** "4:30 PM" today, "Fri 5 Dec, 4:30 PM" otherwise: no seconds, no numeric date. */
function expiryLabel(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return time;
  return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}
