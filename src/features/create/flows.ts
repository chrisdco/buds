import type { Href } from "expo-router";

import type { SceneArt } from "@/components/illustrations/scene";
import { DestinationArt } from "@/components/illustrations/DestinationArt";
import { LocationSearchArt } from "@/components/illustrations/LocationSearchArt";
import { OrderRideArt } from "@/components/illustrations/OrderRideArt";
import { ShareLocationArt } from "@/components/illustrations/ShareLocationArt";
import { TravelTogetherArt } from "@/components/illustrations/TravelTogetherArt";
import type { RoomMode } from "@/types/contracts";

// One create flow per mode (docs/create-flows.md): each mode gets its own
// screen that asks only what that kind of trip needs, instead of one form
// with a mode switch. Every entry point (Home presets, ideas, search, Trips,
// planned reminders) routes through createHref() to the right screen.

export type FlowSlug = "meet" | "event" | "convoy" | "group" | "own-way" | "live";

export interface CreateFlow {
  slug: FlowSlug;
  mode: RoomMode;
  /** Screen title and chooser row title. */
  title: string;
  /** Chooser row meta: what the trip is for. */
  blurb: string;
  /** Hero line on the flow screen: what happens once it starts. */
  how: string;
  art: SceneArt;
  /** Pinned CTA, naming the choice (design law 4). */
  cta: string;
  defaultHours: number | null;
  /** Event rooms (0019): an itinerary instead of one destination. */
  kind?: "event";
  nameFor: (displayName: string) => string;
}

const owned = (displayName: string, thing: string, fallback: string) =>
  displayName ? `${displayName}'s ${thing}` : fallback;

export const CREATE_FLOWS: CreateFlow[] = [
  {
    slug: "meet",
    mode: "converge",
    title: "Meet up",
    blurb: "Everyone heads to one spot",
    how: "Everyone heads to one pin. You'll see live ETAs and who's arrived.",
    art: DestinationArt,
    cta: "Create meetup",
    defaultHours: 4,
    nameFor: (n) => owned(n, "meetup", "Our meetup"),
  },
  {
    // An event behaves like Meet up, one stop at a time (docs/next-features.md §4).
    slug: "event",
    mode: "converge",
    kind: "event",
    title: "Event",
    blurb: "A day with several stops",
    how: "Join once for the whole day. Everyone heads to one stop at a time, and the host moves the group on.",
    art: TravelTogetherArt,
    cta: "Create event",
    defaultHours: 24,
    nameFor: (n) => owned(n, "event", "Our event"),
  },
  {
    slug: "convoy",
    mode: "leader",
    title: "Convoy",
    blurb: "One leader, everyone keeps up",
    how: "Everyone follows the leader. You'll know when someone falls behind.",
    art: OrderRideArt,
    cta: "Start convoy",
    defaultHours: 12,
    nameFor: (n) => owned(n, "convoy", "Our convoy"),
  },
  {
    slug: "group",
    mode: "formation",
    title: "Stay together",
    blurb: "Keep the group within a set distance",
    how: "The group moves together. Anyone who drifts too far gets flagged.",
    art: TravelTogetherArt,
    cta: "Start group trip",
    defaultHours: 12,
    nameFor: (n) => owned(n, "group trip", "Our group trip"),
  },
  {
    slug: "own-way",
    mode: "multitrack",
    title: "Own way",
    blurb: "Everyone has their own destination",
    how: "Each person sets where they're going. See everyone's progress at once.",
    art: LocationSearchArt,
    cta: "Create room",
    defaultHours: 4,
    nameFor: (n) => owned(n, "room", "Our room"),
  },
  {
    slug: "live",
    mode: "solo",
    title: "Share live",
    blurb: "Let people watch where you are",
    how: "Only you share. Anyone with the link can watch you on the map.",
    art: ShareLocationArt,
    cta: "Start sharing",
    defaultHours: 1,
    nameFor: (n) => owned(n, "live location", "My live location"),
  },
];

export function flowFor(slug: FlowSlug): CreateFlow {
  return CREATE_FLOWS.find((f) => f.slug === slug) ?? CREATE_FLOWS[0];
}

export function flowForMode(mode: RoomMode): CreateFlow {
  return CREATE_FLOWS.find((f) => f.mode === mode) ?? CREATE_FLOWS[0];
}

/**
 * Where a /create-style param set should go: the mode's own screen, with
 * the rest of the params (name, dest…) carried along. No mode → the chooser.
 */
export function createHref(params?: Record<string, string>): Href {
  const mode = params?.mode as RoomMode | undefined;
  if (!mode) return params ? { pathname: "/create", params } : "/create";
  const { mode: _mode, ...rest } = params ?? {};
  return { pathname: `/create/${flowForMode(mode).slug}` as never, params: rest };
}
