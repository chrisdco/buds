import type { RoomMode } from "@/types/contracts";

// Params for starting a trip (/create and its flows). Everything travels as
// strings and is validated here, so a bad link falls back to defaults.

const MODES: RoomMode[] = ["solo", "converge", "multitrack", "leader", "formation"];

export interface CreateParams {
  mode: RoomMode;
  limit: number;
  durationHours: number | null;
  name?: string;
  /** Place picked on Home search: seeded into adjust-pin flow post-create. */
  dest?: { lat: number; lng: number; label: string };
}

/** Serialize a picked place for router params (everything travels as strings). */
export function destCreateParams(dest: { lat: number; lng: number; label: string }): Record<string, string> {
  return {
    destLat: String(dest.lat),
    destLng: String(dest.lng),
    destLabel: dest.label.slice(0, 80),
  };
}

/**
 * /create params for "go to this place together" (search, saved, recent,
 * planned, shared). No mode: "How are you going?" asks it next.
 */
export function placeCreateParams(place: { lat: number; lng: number; name: string }): Record<string, string> {
  return destCreateParams({ lat: place.lat, lng: place.lng, label: place.name });
}

/** Validate/coerce /create params; anything unknown falls back to defaults. */
export function parseCreateParams(params: {
  mode?: string | string[];
  limit?: string | string[];
  duration?: string | string[];
  name?: string | string[];
  destLat?: string | string[];
  destLng?: string | string[];
  destLabel?: string | string[];
}): CreateParams {
  const one = (v: string | string[] | undefined): string | undefined =>
    Array.isArray(v) ? v[0] : v;
  const mode = one(params.mode);
  const limit = Number.parseInt(one(params.limit) ?? "", 10);
  const duration = one(params.duration);
  const name = one(params.name)?.trim().slice(0, 60);
  // Number("") is 0: a missing coordinate must not become Null Island.
  const coord = (v: string | string[] | undefined) => {
    const s = one(v)?.trim();
    return s ? Number(s) : Number.NaN;
  };
  const destLat = coord(params.destLat);
  const destLng = coord(params.destLng);
  const destLabel = one(params.destLabel)?.trim().slice(0, 80);
  return {
    mode: MODES.includes(mode as RoomMode) ? (mode as RoomMode) : "converge",
    limit: Number.isInteger(limit) && limit >= 1 && limit <= 10 ? limit : 10,
    durationHours:
      duration === "none" ? null : duration === "4" || duration === "12" || duration === "24"
        ? Number(duration)
        : 12,
    name: name && name.length > 0 ? name : undefined,
    dest:
      Number.isFinite(destLat) && Number.isFinite(destLng) && destLabel
        ? { lat: destLat, lng: destLng, label: destLabel }
        : undefined,
  };
}
