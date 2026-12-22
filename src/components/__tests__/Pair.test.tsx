import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { Pair, type PairPose } from "@/components/Pair";
import { useSessionStore } from "@/stores/sessionStore";

const POSES: PairPose[] = ["waiting", "moving", "searching", "together", "arrived", "over"];

describe("Pair", () => {
  afterEach(() => useSessionStore.setState({ showPair: true }));

  it.each(POSES)("draws %s, hidden from screen readers", async (pose) => {
    await render(<Pair pose={pose} />);
    expect(screen.queryByTestId(`pair-${pose}`)).toBeNull();
    expect(screen.getByTestId(`pair-${pose}`, { includeHiddenElements: true })).toBeTruthy();
  });

  it("turned off in Settings: shows what was there before", async () => {
    useSessionStore.setState({ showPair: false });
    await render(<Pair pose="moving" fallback={<Text>Spinner</Text>} />);
    expect(screen.getByText("Spinner")).toBeTruthy();
    expect(screen.queryByTestId("pair-moving", { includeHiddenElements: true })).toBeNull();
  });

  it("can be tapped when asked to", async () => {
    const onPress = jest.fn();
    await render(<Pair pose="waiting" onPress={onPress} />);
    await fireEvent.press(screen.getByRole("button", { name: "Two little buds" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
