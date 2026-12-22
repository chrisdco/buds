import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { TalkBar } from "@/features/talk/TalkBar";
import { TalkButton } from "@/features/talk/TalkButton";
import * as inbound from "@/features/talk/inbound";
import * as outbound from "@/features/talk/outbound";
import { useMembersStore } from "@/stores/membersStore";
import { resetTalkStore, useTalkStore } from "@/stores/talkStore";

jest.mock("@/features/talk/audio");
jest.mock("@/features/talk/inbound");
jest.mock("@/features/talk/outbound");

const clip = (id: string, userId: string) => ({ id, userId, ms: 4_200, data: "" });

beforeEach(() => {
  jest.clearAllMocks();
  resetTalkStore();
  useMembersStore.setState({ members: { asha: { name: "Asha" }, ben: { name: "Ben" } } as never });
});

it("says whose voice it is, what you missed, and what you can hear again", async () => {
  await render(<TalkBar bottom={0} />);
  expect(screen.toJSON()).toBeNull();

  await act(async () => useTalkStore.setState({ talking: { ben: 1 } }));
  expect(screen.getByText("Ben is talking…")).toBeTruthy();

  await act(async () => useTalkStore.setState({ playing: clip("a", "asha") }));
  expect(screen.getByLabelText("Asha is speaking. Stop")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("talk-play"));
  expect(inbound.playWaiting).toHaveBeenCalled();

  await act(async () => useTalkStore.setState({ playing: null, talking: {}, last: clip("a", "asha") }));
  expect(screen.getByText("Play Asha again")).toBeTruthy();

  await act(async () => useTalkStore.setState({ unheard: [clip("b", "ben"), clip("c", "asha")] }));
  expect(screen.getByText("2 messages")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("talk-dismiss"));
  expect(inbound.dismissTalk).toHaveBeenCalled();
});

it("tells you what letting go will do", async () => {
  await render(<TalkBar bottom={0} />);
  await act(async () => useTalkStore.setState({ me: { phase: "recording", startedAtMs: Date.now() } }));
  expect(screen.getByText("Let go to send")).toBeTruthy();
  await act(async () => useTalkStore.setState({ canceling: true }));
  expect(screen.getByText("Let go to cancel")).toBeTruthy();

  await act(async () => useTalkStore.setState({ me: { phase: "idle" }, canceling: false, sent: true }));
  expect(screen.getByText("Sent")).toBeTruthy();
  await act(async () => useTalkStore.setState({ playing: clip("a", "asha") }));
  expect(screen.queryByText("Sent")).toBeNull();
});

it("works by tapping twice with a screen reader, and closes the microphone when it goes away", async () => {
  const ui = await render(
    <GestureHandlerRootView>
      <TalkButton />
    </GestureHandlerRootView>,
  );
  const activate = () => fireEvent(screen.getByTestId("room-talk"), "accessibilityAction", { nativeEvent: { actionName: "activate" } });
  await act(async () => activate());
  expect(outbound.pressTalk).toHaveBeenCalledTimes(1);
  await act(async () => useTalkStore.setState({ me: { phase: "recording", startedAtMs: Date.now() } }));
  await act(async () => activate());
  expect(outbound.releaseTalk).toHaveBeenCalledTimes(1);
  await ui.unmount();
  expect(outbound.abortTalk).toHaveBeenCalled();
});
