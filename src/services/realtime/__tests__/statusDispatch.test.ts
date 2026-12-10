import { AppState } from "react-native";

import { notifyAlert } from "@/services/notifications";
import { dispatchControl } from "@/services/realtime/roomDispatch";
import { useMembersStore } from "@/stores/membersStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useUiStore } from "@/stores/uiStore";
import type { MemberRow } from "@/types/contracts";

jest.mock("@/services/notifications", () => ({ notifyAlert: jest.fn(() => Promise.resolve()) }));

const ME = "u-me";
const ROHAN = "u-rohan";

function row(userId: string, status: MemberRow["status"] = null): MemberRow {
  return {
    id: `m-${userId}`,
    room_id: "room-1",
    user_id: userId,
    display_name: userId === ROHAN ? "Rohan" : "Me",
    role: "traveler",
    sharing: true,
    arrived_at: null,
    last_lat: null,
    last_lng: null,
    last_heading: null,
    last_speed: null,
    last_seen_at: null,
    joined_at: new Date().toISOString(),
    left_at: null,
    kicked: false,
    sos_at: null,
    status,
  };
}

const change = (record: MemberRow) => ({ operation: "UPDATE", record, old_record: null });
const titles = () => useUiStore.getState().toasts.map((a) => a.title);

beforeEach(() => {
  useMembersStore.getState().reset();
  useUiStore.setState({ toasts: [] });
  useSessionStore.setState({ userId: ME });
  Object.defineProperty(AppState, "currentState", { value: "active", configurable: true });
  jest.mocked(notifyAlert).mockClear();
});

it("toasts a bud's new status once", () => {
  useMembersStore.getState().applyMemberRow(row(ROHAN));
  const at = new Date().toISOString();
  dispatchControl("member_change", change(row(ROHAN, { k: "fuel", at })) as never);
  expect(titles()).toContain("Rohan: Need fuel");
  expect(useMembersStore.getState().members[ROHAN].status?.k).toBe("fuel");

  // The same row again (another column changed) says nothing new.
  const before = titles().length;
  dispatchControl("member_change", change(row(ROHAN, { k: "fuel", at })) as never);
  expect(titles()).toHaveLength(before);
});

it("stays quiet for my own status, a clear, and an old status", () => {
  dispatchControl("member_change", change(row(ME, { k: "break", at: new Date().toISOString() })) as never);
  dispatchControl("member_change", change(row(ROHAN, null)) as never);
  const old = new Date(Date.now() - 10 * 60_000).toISOString();
  dispatchControl("member_change", change(row(ROHAN, { k: "late", mins: 20, at: old })) as never);
  expect(titles()).toEqual([]);
  // Still shown on the row: it's within 30 minutes.
  expect(useMembersStore.getState().members[ROHAN].status?.mins).toBe(20);
});

it("notifies instead when the app is in the background", () => {
  Object.defineProperty(AppState, "currentState", { value: "background", configurable: true });
  dispatchControl("member_change", change(row(ROHAN, { k: "puncture", at: new Date().toISOString() })) as never);
  expect(titles()).toEqual([]);
  expect(notifyAlert).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Rohan: Puncture", body: "Open Buds to see where they are." }),
  );
});
