import { render, renderHook, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import * as Reanimated from "react-native-reanimated";

import { NoticeRoom, resizeRoom } from "./notice-room";
import { motion } from "./tokens";

/** A room's two values, as a screen holds them: its height (below 0 until measured) and how open its gap is. */
async function room(height: number, open: number) {
  const { result } = await renderHook(() => ({ height: Reanimated.useSharedValue(height), open: Reanimated.useSharedValue(open) }));
  return result.current;
}

/** `withTiming`'s calls from here on: the test setup's stand-in records them (a worklet keeps the function it was built with, so a spy would see nothing). */
function timings() {
  const timing = jest.mocked(Reanimated.withTiming);
  timing.mockClear();
  return timing;
}

afterEach(() => jest.restoreAllMocks());

describe("resizeRoom", () => {
  it("takes the first measure at once, so a screen opened offline shows the notice in place", async () => {
    const { height, open } = await room(-1, 1);
    const timing = timings();
    resizeRoom(height, open, 40.4, false);
    expect(timing).not.toHaveBeenCalled();
    expect(height.get()).toBe(40);
    expect(open.get()).toBe(1);
  });

  it("opens over 200 ms as a notice arrives, so the blocks under it slide down rather than jump (F6)", async () => {
    const { height, open } = await room(0, 0);
    const timing = timings();
    resizeRoom(height, open, 40, false);
    expect(timing).toHaveBeenCalledWith(40, expect.objectContaining({ duration: motion.contentInsert }));
    expect(timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: motion.contentInsert }));
  });

  it("closes quicker, over 150 ms, as it goes", async () => {
    const { height, open } = await room(40, 1);
    const timing = timings();
    resizeRoom(height, open, 0, false);
    expect(timing).toHaveBeenCalledWith(0, expect.objectContaining({ duration: motion.exit }));
  });

  it("opens at once under reduced motion", async () => {
    const { height, open } = await room(0, 0);
    const timing = timings();
    resizeRoom(height, open, 40, true);
    expect(timing).not.toHaveBeenCalled();
    expect(height.get()).toBe(40);
    expect(open.get()).toBe(1);
  });

  it("under reduced motion, closes at once only after the notice's 150 ms fade-out, so the fade is not clipped", async () => {
    const { height, open } = await room(40, 1);
    const delay = jest.mocked(Reanimated.withDelay);
    delay.mockClear();
    const timing = timings();
    resizeRoom(height, open, 0, true);
    // Held for the notice's fade-out (NOTICE_OUT), whatever the system setting does to delays...
    expect(delay).toHaveBeenCalledTimes(2);
    for (const [wait, , reduceMotion] of delay.mock.calls) {
      expect(wait).toBe(motion.exit);
      expect(reduceMotion).toBe(Reanimated.ReduceMotion.Never);
    }
    // ...then it snaps shut, with no easing.
    expect(timing).toHaveBeenCalledWith(0, { duration: 0 });
    expect(timing).not.toHaveBeenCalledWith(0, expect.objectContaining({ duration: motion.exit }));
  });
});

describe("NoticeRoom", () => {
  it("is there while empty, taking back the screen's gap on its side, so a notice can open it", async () => {
    await render(
      <NoticeRoom edge="bottom" gap={28} shown={false}>
        {null}
      </NoticeRoom>,
    );
    expect(StyleSheet.flatten(screen.getByTestId("notice-room").props.style)).toMatchObject({ height: 0, marginBottom: -28 });
  });

  it("sizes itself to its notice until measured, with its gap open", async () => {
    await render(
      <NoticeRoom gap={28} shown>
        <Text>Offline</Text>
      </NoticeRoom>,
    );
    const style = StyleSheet.flatten(screen.getByTestId("notice-room").props.style);
    expect(style).toMatchObject({ marginTop: -0 });
    expect(style).not.toHaveProperty("height");
  });

  it("stays out of the accessibility tree itself while its notice can still be read", async () => {
    await render(
      <NoticeRoom gap={28} shown>
        <Text>Offline</Text>
      </NoticeRoom>,
    );
    expect(screen.getByTestId("notice-room").props.importantForAccessibility).toBe("no");
    expect(screen.getByText("Offline")).toBeOnTheScreen();
  });
});
