// A second person for the device tests: a scripted friend who starts a trip
// on the local test server and drives a real road, sending exactly what a
// phone running Buds sends. No second emulator needed.
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";

type LngLat = [number, number];

/** BKC to Bandra, Mumbai: a few km with real corners. */
export const START = { latitude: 19.0665, longitude: 72.8692 };
const PLACE = { lat: 19.0544, lng: 72.8302, label: "Bandra" };
/** ~50 km/h: quick enough to reach corners during a test. */
const SPEED_MS = 14;

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;
function metres(a: LngLat, b: LngLat): number {
  const x = rad(b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2));
  return Math.hypot(x, rad(b[1] - a[1])) * R;
}

export class Road {
  constructor(private pts: LngLat[]) {}
  /** The road the app itself will draw: same public service, same two ends. */
  static async load(): Promise<Road> {
    const url = `https://router.project-osrm.org/route/v1/driving/${START.longitude},${START.latitude};${PLACE.lng},${PLACE.lat}?overview=full&geometries=geojson`;
    const json = (await (await fetch(url)).json()) as { routes: { geometry: { coordinates: LngLat[] } }[] };
    return new Road(json.routes[0].geometry.coordinates);
  }
  at(m: number): { lng: number; lat: number; heading: number } {
    let left = Math.max(0, m);
    for (let i = 1; i < this.pts.length; i++) {
      const [a, b] = [this.pts[i - 1], this.pts[i]];
      const d = metres(a, b);
      if (left <= d || i === this.pts.length - 1) {
        const k = d === 0 ? 0 : Math.min(1, left / d);
        const heading = (Math.atan2((b[0] - a[0]) * Math.cos(rad(a[1])), b[1] - a[1]) * 180) / Math.PI;
        return { lng: a[0] + (b[0] - a[0]) * k, lat: a[1] + (b[1] - a[1]) * k, heading: (heading + 360) % 360 };
      }
      left -= d;
    }
    throw new Error("empty road");
  }
}

export class Bud {
  private db = createClient(process.env.BUD_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  private channel: RealtimeChannel | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private startedMs = 0;
  id = "";
  roomId = "";
  code = "";

  constructor(
    private name: string,
    private road: Road,
    /** Metres already driven when the clock starts. */
    private headStart = 0,
  ) {}

  private async rpc<T = Record<string, unknown>>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error || !data?.ok) throw new Error(`${fn}: ${error?.message ?? JSON.stringify(data)}`);
    return data as T;
  }

  async startTrip(tripName: string): Promise<void> {
    const { data, error } = await this.db.auth.signInAnonymously();
    if (error) throw error;
    this.id = data.user!.id;
    const made = await this.rpc<{ room: { id: string; code: string } }>("create_room", {
      p_name: tripName,
      p_display_name: this.name,
      p_mode: "converge",
      p_traveler_limit: 10,
      p_expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      p_settings: {},
    });
    this.roomId = made.room.id;
    this.code = made.room.code;
    await this.rpc("set_destination", { p_room_id: this.roomId, p_lat: PLACE.lat, p_lng: PLACE.lng, p_label: PLACE.label });
  }

  /** Metres along the road now. */
  driven(): number {
    return this.headStart + ((Date.now() - this.startedMs) / 1000) * SPEED_MS;
  }

  async drive(): Promise<void> {
    await this.db.realtime.setAuth();
    const channel = this.db.channel(`room:${this.roomId}`, {
      config: { private: true, broadcast: { self: false }, presence: { key: this.id } },
    });
    await new Promise<void>((resolve, reject) => {
      channel.subscribe((status, err) => {
        if (status === "SUBSCRIBED") resolve();
        else if (status !== "CLOSED") reject(err ?? new Error(status));
      });
    });
    this.channel = channel;
    await channel.track({ v: 1, name: this.name, role: "traveler", sharing: true, appState: "fg", dev: "bot", go: "two", risk: true });
    this.startedMs = Date.now();
    this.tick();
    this.timer = setInterval(() => this.tick(), 2_500);
  }

  private saved = 0;
  private tick(): void {
    const p = this.road.at(this.driven());
    void this.channel?.send({
      type: "broadcast",
      event: "loc",
      payload: { v: 1, u: this.id, t: Date.now(), la: +p.lat.toFixed(5), ln: +p.lng.toFixed(5), h: Math.round(p.heading), s: SPEED_MS, a: 6, st: "mv" },
    });
    // The saved copy, for whoever opens the trip later.
    if (Date.now() - this.saved < 20_000) return;
    this.saved = Date.now();
    void this.db.rpc("update_last_seen", { p_room_id: this.roomId, p_lat: p.lat, p_lng: p.lng, p_heading: p.heading, p_speed: SPEED_MS });
  }

  sos(on: boolean): Promise<unknown> {
    return this.rpc("set_sos", { p_room_id: this.roomId, p_active: on });
  }

  async endTrip(): Promise<void> {
    await this.rpc("end_room", { p_room_id: this.roomId });
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    if (this.channel) await this.db.removeChannel(this.channel);
  }
}
