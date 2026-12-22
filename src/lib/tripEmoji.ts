import type { RoomSettings } from "@/types/contracts";

// Optional trip icon, picked by the host and kept in the room's settings so
// everyone in the trip sees the same one. No pick: the trip type's icon.

export const TRIP_EMOJI: readonly { emoji: string; name: string }[] = [
  { emoji: "🍜", name: "noodles" },
  { emoji: "☕", name: "coffee" },
  { emoji: "🍻", name: "drinks" },
  { emoji: "🎬", name: "movie" },
  { emoji: "🎉", name: "party" },
  { emoji: "🎂", name: "birthday" },
  { emoji: "💍", name: "wedding" },
  { emoji: "🏖️", name: "beach" },
  { emoji: "⛰️", name: "mountain" },
  { emoji: "🏕️", name: "camping" },
  { emoji: "🚗", name: "car" },
  { emoji: "🏍️", name: "motorbike" },
  { emoji: "🚲", name: "bicycle" },
  { emoji: "✈️", name: "plane" },
  { emoji: "⚽", name: "football" },
  { emoji: "🏏", name: "cricket" },
  { emoji: "🎵", name: "music" },
  { emoji: "🛍️", name: "shopping" },
  { emoji: "🎓", name: "graduation" },
  { emoji: "❤️", name: "heart" },
];

const KNOWN = new Set(TRIP_EMOJI.map((e) => e.emoji));

/** A picked emoji, or null. Settings come from someone else's phone: only ones we offer count. */
export function knownEmoji(value: unknown): string | null {
  return typeof value === "string" && KNOWN.has(value) ? value : null;
}

export function roomEmoji(settings: RoomSettings | null | undefined): string | null {
  return knownEmoji(settings?.emoji);
}
