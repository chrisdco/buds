import type { RoomMode, RoomSettings } from "@/types/contracts";

/**
 * Invite links are https, not buds://: WhatsApp and SMS only make web links
 * tappable, and someone without Buds needs a page to land on. The page
 * (web/invite, on Vercel) shows the room and offers the app; the path is
 * /join/CODE, which the app's parser and join/[code] route already handle.
 */
export const INVITE_ORIGIN = "https://buds-join.vercel.app";

export function inviteUrl(code: string, mode?: RoomMode): string {
  // "Share live" is one person sharing: the link says so, and the app opens
  // it as someone who only watches (app/join/[code].tsx).
  return `${INVITE_ORIGIN}/join/${code}${mode === "solo" ? "?watch=1" : ""}`;
}

/** The web viewer: watch the room in a browser, once the host allows it. */
export function watchUrl(code: string): string {
  return `${INVITE_ORIGIN}/watch/${code}`;
}

/** The live page for someone sharing from a browser. */
export function tripUrl(code: string): string {
  return `${INVITE_ORIGIN}/trip/${code}`;
}

/** Share text for the watch link: for people who won't install Buds. */
export function watchMessage(room: { name: string; code: string }): string {
  return `Watch “${room.name}” live in your browser, no app needed:
${watchUrl(room.code)}`;
}

/** First line of the share text: the plan, not the code. */
export function inviteHeadline(mode: RoomMode, name: string, dest: string | null, untilHome = false): string {
  if (untilHome) return "Here's where I am, live, until I get home.";
  switch (mode) {
    case "converge":
      return dest ? `Meet me at ${dest}.` : `Join my meet-up “${name}”.`;
    case "leader":
      return dest ? `Convoy to ${dest}, follow me.` : `Join my convoy “${name}”.`;
    case "formation":
      return dest ? `Let's stick together at ${dest}.` : `Let's stick together: “${name}”.`;
    case "multitrack":
      return `Join “${name}” so we can see everyone's ETA.`;
    case "solo":
      return "Here's where I am, live.";
  }
}

export function inviteMessage(
  room: { mode: RoomMode; name: string; code: string; settings?: RoomSettings },
  dest: string | null,
): string {
  const follow = room.mode === "solo" ? "Follow along on the map:" : "See each other on the map on the way:";
  return `${inviteHeadline(room.mode, room.name, dest, room.settings?.stop_on_arrival === true)} ${follow}\n${inviteUrl(room.code, room.mode)}\n${
    room.settings?.web_join === true || (room.mode === "solo" && room.settings?.web_view === true) ? `No app needed, it works in your browser. Code: ${room.code}` : `(or enter code ${room.code} in Buds)`
  }`;
}

/** For a bud whose dot stopped moving: opening the app is what brings it back. */
export function nudgeMessage(name: string, code: string, viaWeb = false): string {
  const start = `${name.split(" ")[0]}, we can't see you on the map any more.`;
  if (viaWeb) return `${start} Open this page and it picks up again:\n${tripUrl(code)}`;
  return `${start} Open Buds and it picks up again:\n${inviteUrl(code)}`;
}

/** Opens WhatsApp's share picker with the text; a browser page if WhatsApp is missing. */
export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
