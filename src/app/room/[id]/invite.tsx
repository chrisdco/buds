import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { Share, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";

import { NavHeader, StickyFooter } from "@/components/layout";
import { Button, LoadingView, Screen } from "@/components/ui";
import { radius } from "@/constants/theme";
import { fontFamily } from "@/constants/fonts";
import { useRoomStore } from "@/stores/roomStore";
import { makeStyles } from "@/theme";

export default function InviteScreen() {
  const styles = useStyles();
  const room = useRoomStore((s) => s.room);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  const copyCode = (code: string) => {
    void Clipboard.setStringAsync(code);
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
  const link = `buds://join/${room.code}`;

  const share = () =>
    void Share.share({
      message: `Join my Buds room “${room.name}” — code ${room.code}\n${link}`,
    });

  return (
    <Screen>
      <NavHeader title="Invite your buds" />
      <View style={styles.header}>
        <Text style={styles.sub}>
          Scan the QR with a phone camera, or share the code.
        </Text>
      </View>

      <View style={styles.qrBox}>
        {/* QR stays pure black-on-white regardless of theme: scanners need
        the contrast, so these two literals are intentionally not tokens. */}
        <QRCode value={link} size={210} backgroundColor="#FFFFFF" color="#0F1115" />
      </View>

      <Text style={styles.code}>{room.code}</Text>
      <Text style={styles.expiry}>
        {room.expires_at
          ? `Works until ${expiryLabel(room.expires_at)}`
          : "No expiry — works until the host ends the room"}
      </Text>

      <View style={{ flex: 1 }} />
      <StickyFooter>
        <Button label="Share invite" testID="invite-share" onPress={share} />
        <Button
          label={copied ? "Copied!" : "Copy code"}
          variant="ghost"
          testID="invite-copy"
          onPress={() => copyCode(room.code)}
        />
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
