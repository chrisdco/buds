// For the device tests (e2e/guest.e2e.ts): Asha starts a trip, and Sam joins
// it from a browser, with the page's own code (page.mjs). Prints one JSON line
// with the trip's code and who they are, then does what each line on stdin
// says: hide, show, stop, leave.
import { createInterface } from "node:readline";

import { createClient } from "@supabase/supabase-js";
import { WebSocket } from "ws";

import { browser, KEY, until, URL } from "./page.mjs";

const PLACE = { lat: 19.0544, lng: 72.8302 };
const asha = createClient(URL, KEY, { auth: { persistSession: false }, realtime: { transport: WebSocket } });
const must = async (call) => {
  const { data, error } = await call;
  if (error || !data.ok) throw new Error(error?.message ?? JSON.stringify(data));
  return data;
};

const { error } = await asha.auth.signInAnonymously();
if (error) throw error;
const { room } = await must(asha.rpc("create_room", { p_name: "Bandra", p_display_name: "Asha", p_mode: "converge" }));
await must(asha.rpc("set_destination", { p_room_id: room.id, p_lat: PLACE.lat, p_lng: PLACE.lng, p_label: "Bandra" }));

const page = browser().open(room.code);
let m = 0;
const drive = () => page.move(19.07 - (m += 10) / 111_320, 72.865);
drive();
setInterval(drive, 1_000);
await page.join("Sam");
await until("Sam on the trip", () => page.text().includes("Sam (you)"), 15_000);
const { members } = await must(asha.rpc("get_room_snapshot", { p_room_id: room.id }));
console.log(JSON.stringify({ code: room.code, sam: members.find((x) => x.display_name === "Sam").user_id }));

const does = { hide: () => page.hide(true), show: () => page.hide(false), stop: () => page.tap("Stop sharing"), leave: () => page.tap("Leave") };
for await (const line of createInterface({ input: process.stdin })) await does[line]?.();
process.exit();
