import type { MemberLive, RoomRow } from "@/types/contracts";

// Event rooms, part E3 (docs/next-features.md §4): cars. The list is on the
// room, who rides where is on each member. One driver per car (the server
// makes sure). On the map a car shows once, as its driver, when the driver
// is sharing; passengers can then stop sharing without vanishing.

export const MAX_EVENT_CARS = 12;

export interface EventCar {
  id: string;
  name: string;
}

export interface CarGroup extends EventCar {
  driver: MemberLive | null;
  passengers: MemberLive[];
  /** Everyone in the car, driver first. */
  riders: MemberLive[];
}

export function parseCars(raw: unknown): EventCar[] {
  if (!Array.isArray(raw)) return [];
  const out: EventCar[] = [];
  for (const c of raw) {
    if (!c || typeof c !== "object") continue;
    const { id, name } = c as { id?: unknown; name?: unknown };
    if (typeof id !== "string" || !id) continue;
    out.push({ id, name: typeof name === "string" && name.trim() ? name.trim() : "Car" });
  }
  return out;
}

const active = (m: MemberLive) => m.role === "traveler";

/** Cars with their riders, in the order they were added. */
export function carGroups(room: Pick<RoomRow, "cars"> | null | undefined, members: MemberLive[]): CarGroup[] {
  const cars = parseCars(room?.cars);
  return cars.map((car) => {
    const inCar = members.filter((m) => active(m) && m.carId === car.id);
    const driver = inCar.find((m) => m.carRole === "driver") ?? null;
    const passengers = inCar.filter((m) => m !== driver).sort((a, b) => a.name.localeCompare(b.name));
    return { ...car, driver, passengers, riders: driver ? [driver, ...passengers] : passengers };
  });
}

/** Travelers not in any car yet. */
export function unseated(room: Pick<RoomRow, "cars"> | null | undefined, members: MemberLive[]): MemberLive[] {
  const ids = new Set(parseCars(room?.cars).map((c) => c.id));
  return members.filter((m) => active(m) && !(m.carId && ids.has(m.carId)));
}

/** "Swift · 3" on the driver's map marker; nothing for a lone driver. */
export function carMarkerLabels(groups: CarGroup[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const g of groups) {
    if (g.driver && g.riders.length > 1) out[g.driver.userId] = `${g.name} · ${g.riders.length}`;
  }
  return out;
}

/**
 * Passengers to leave off the map: their car's driver is sharing, so the
 * car is already there. A passenger without a sharing driver still shows.
 */
export function hiddenPassengerIds(groups: CarGroup[]): Set<string> {
  const out = new Set<string>();
  for (const g of groups) {
    if (!g.driver?.sharing) continue;
    for (const p of g.passengers) out.add(p.userId);
  }
  return out;
}

/** The car I'm in, if any. */
export function myCar(groups: CarGroup[], userId: string | null): CarGroup | null {
  if (!userId) return null;
  return groups.find((g) => g.riders.some((m) => m.userId === userId)) ?? null;
}
