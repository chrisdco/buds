import { act, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { RoomFabs } from "@/features/room/RoomOverlays";
import { resetTalkStore, useTalkStore } from "@/stores/talkStore";

jest.mock("@/features/talk/audio");
jest.mock("@/features/talk/outbound");

const fabs = (slots: number) => (
  <GestureHandlerRootView>
    <RoomFabs bottom={0} autoCamera onRecenter={jest.fn()} sos={{ active: false, onPress: jest.fn() }} status={{ label: null, onPress: jest.fn() }} talk slots={slots} />
  </GestureHandlerRootView>
);
const shown = () => ["room-recenter", "room-talk", "room-status", "room-sos"].filter((id) => screen.queryByTestId(id));

it("gives up re-center, then talk, and never status or SOS", async () => {
  resetTalkStore();
  const ui = await render(fabs(4));
  expect(shown()).toEqual(["room-recenter", "room-talk", "room-status", "room-sos"]);
  await ui.rerender(fabs(3));
  expect(shown()).toEqual(["room-talk", "room-status", "room-sos"]);
  await ui.rerender(fabs(2));
  expect(shown()).toEqual(["room-status", "room-sos"]);
  await ui.rerender(fabs(0));
  expect(shown()).toEqual(["room-status", "room-sos"]);
});

it("doesn't take the talk button from under a pressing finger", async () => {
  await act(async () => useTalkStore.setState({ me: { phase: "recording", startedAtMs: Date.now() } }));
  await render(fabs(2));
  expect(shown()).toContain("room-talk");
});
