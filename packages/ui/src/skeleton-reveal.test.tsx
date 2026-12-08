import { act, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import * as Reanimated from "react-native-reanimated";

import { revealTimings, SkeletonReveal } from "./skeleton";
import { motion } from "./tokens";

/**
 * A layout-animation builder that remembers how it was built (`FadeIn.duration(150).easing(…)`),
 * so a test can read back which fade a view was given. The shared Jest stand-in for Reanimated
 * returns one anonymous builder for every chain, which says nothing.
 */
type Built = Record<string, unknown>;
const CHAIN = new Set(["delay", "duration", "easing", "reduceMotion", "withInitialValues"]);
function recorder(state: Built): unknown {
  return new Proxy(
    {},
    {
      get: (_target, key) => {
        if (key === "built") return state;
        if (typeof key === "string" && CHAIN.has(key)) return (value: unknown) => recorder({ ...state, [key]: value });
        return undefined;
      },
    },
  );
}

const reanimated = Reanimated as unknown as Record<string, unknown>;
const built = (animation: unknown) => (animation as { built?: Built } | undefined)?.built;

/** The view a line of text sits in: the reveal's layer. */
const layerOf = (text: string) => screen.getByText(text).parent;

function Reveal({ loading }: { loading: boolean }) {
  return (
    <SkeletonReveal loading={loading} skeleton={<Text>Placeholder</Text>}>
      <Text>Plan</Text>
    </SkeletonReveal>
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.replaceProperty(reanimated, "FadeIn", recorder({ kind: "FadeIn" }));
  jest.replaceProperty(reanimated, "FadeOut", recorder({ kind: "FadeOut" }));
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("revealTimings", () => {
  it("crossfades: the skeleton out over 150 ms as the content comes in over 250", () => {
    expect(revealTimings(false)).toEqual({ contentIn: motion.fast, skeletonOut: motion.exit });
  });

  it("keeps both fades under reduced motion, the arrival a quicker plain fade", () => {
    expect(revealTimings(true)).toEqual({ contentIn: motion.quick, skeletonOut: motion.exit });
  });
});

describe("SkeletonReveal", () => {
  it("shows nothing for 300 ms, then the whole skeleton, chrome and all (R9)", async () => {
    await render(<Reveal loading />);
    const opacity = () => StyleSheet.flatten(layerOf("Placeholder")?.props.style)?.opacity;
    expect(opacity()).toBe(0);
    await act(() => jest.advanceTimersByTime(motion.showAfter - 1));
    expect(opacity()).toBe(0);
    await act(() => jest.advanceTimersByTime(1));
    expect(opacity()).toBeUndefined();
  });

  it("crossfades a slow load into its content", async () => {
    const { rerender } = await render(<Reveal loading />);
    await act(() => jest.advanceTimersByTime(motion.showAfter));
    expect(built(layerOf("Placeholder")?.props.exiting)).toMatchObject({ duration: motion.exit, kind: "FadeOut" });
    await rerender(<Reveal loading={false} />);
    expect(screen.queryByText("Placeholder")).toBeNull();
    expect(built(layerOf("Plan")?.props.entering)).toMatchObject({ duration: motion.fast, kind: "FadeIn" });
  });

  it("under reduced motion, shows the content at once with a plain, quicker fade that still runs", async () => {
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    const { rerender } = await render(<Reveal loading />);
    await act(() => jest.advanceTimersByTime(motion.showAfter));
    expect(built(layerOf("Placeholder")?.props.exiting)).toMatchObject({
      duration: motion.exit,
      kind: "FadeOut",
      reduceMotion: Reanimated.ReduceMotion.Never,
    });
    await rerender(<Reveal loading={false} />);
    // Nothing waits on the fade: the content is there, and the placeholder gone, in the same render.
    expect(screen.getByText("Plan")).toBeOnTheScreen();
    expect(screen.queryByText("Placeholder")).toBeNull();
    const entering = built(layerOf("Plan")?.props.entering);
    expect(entering).toMatchObject({ duration: motion.quick, kind: "FadeIn", reduceMotion: Reanimated.ReduceMotion.Never });
    expect(entering).not.toHaveProperty("withInitialValues");
  });

  it("goes straight to the content when the load ends before a skeleton would show", async () => {
    const { rerender } = await render(<Reveal loading />);
    await act(() => jest.advanceTimersByTime(motion.showAfter - 1));
    expect(layerOf("Placeholder")?.props.exiting).toBeUndefined();
    await rerender(<Reveal loading={false} />);
    expect(layerOf("Plan")?.props.entering).toBeUndefined();
  });

  it("draws content that is already there as the screen opens without a fade", async () => {
    await render(<Reveal loading={false} />);
    expect(screen.queryByText("Placeholder")).toBeNull();
    expect(layerOf("Plan")?.props.entering).toBeUndefined();
  });

  it("starts each new wait unseen", async () => {
    const { rerender } = await render(<Reveal loading />);
    await act(() => jest.advanceTimersByTime(motion.showAfter));
    await rerender(<Reveal loading={false} />);
    await rerender(<Reveal loading />);
    await rerender(<Reveal loading={false} />);
    expect(layerOf("Plan")?.props.entering).toBeUndefined();
  });
});
