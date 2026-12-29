import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { createGestureController, getByGestureTestId } from "react-native-gesture-handler/jest-utils";
import type { ReactElement } from "react";
import * as Reanimated from "react-native-reanimated";
import { Dimensions, StyleSheet, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { contrast } from "./contrast-for-tests";
import { Chip, ChipRow, HoldButton, RoundButton, Segmented, TextField } from "./controls";
import { MessageScreen } from "./layout";
import { ThemeProvider } from "./primitives";
import { initials } from "./initials";
import { Avatar, ListCardCell, Row } from "./rows";
import { PlaceholderRows } from "./skeleton";
import { QuietState } from "./states";
import { customerTheme, staffDarkTheme, staffTheme, themeForScript } from "./tokens";

const metrics = { frame: { height: 844, width: 390, x: 0, y: 0 }, insets: { bottom: 34, left: 0, right: 0, top: 47 } };
const themed = async (node: ReactElement, theme = staffTheme) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider theme={theme}>{node}</ThemeProvider>
    </SafeAreaProvider>,
  );

/** VoiceOver treats an `accessible` view as one element and skips everything inside it. */
type Node = ReturnType<typeof screen.getByRole>;

function insideAccessibleAncestor(node: Node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.props.accessible === true) return true;
  }
  return false;
}

describe("Row", () => {
  it("keeps a nested button reachable by VoiceOver when the row itself is not a button", async () => {
    await themed(
      <Row subtitle="Bus 1" title="Asha Example" trailing={<RoundButton accessibilityLabel="Call Asha Example" icon={{ ios: "phone.fill", md: "call" }} />} />,
    );
    const call = screen.getByRole("button", { name: "Call Asha Example" });
    expect(insideAccessibleAncestor(call)).toBe(false);
    expect(screen.getByLabelText("Asha Example, Bus 1")).toBeOnTheScreen();
  });

  it("reads a plain row as one element with its own label", async () => {
    await themed(<Row accessibilityLabel="Client A, 4 Nov – 10 Nov" title="Client A" />);
    expect(screen.getByLabelText("Client A, 4 Nov – 10 Nov")).toBeOnTheScreen();
  });

  it("makes the whole row one button when it can be pressed, spoken with all its words", async () => {
    const onPress = jest.fn();
    await themed(<Row onPress={onPress} subtitle="3 travellers" title="Bus 2" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bus 2, 3 travellers" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("speaks a pressable row's own label where it has one", async () => {
    await themed(<Row accessibilityLabel="Show Client A" onPress={jest.fn()} subtitle="4 Nov – 10 Nov" title="Client A" />);
    expect(screen.getByRole("button", { name: "Show Client A" })).toBeOnTheScreen();
  });
});

describe("a row's title", () => {
  const NAME = "Expense rejected by the regional manager";
  const window = Dimensions.get("window");
  const textSize = (fontScale: number) => act(async () => Dimensions.set({ screen: { ...window, fontScale }, window: { ...window, fontScale } }));
  afterEach(() => textSize(window.fontScale));

  it.each([staffTheme, customerTheme])("takes the 24-point line, as it can wrap (17/24), in $name", async (theme) => {
    await themed(<Row title={NAME} />, theme);
    expect(StyleSheet.flatten(screen.getByText(NAME).props.style)).toMatchObject({ fontSize: 17, lineHeight: 24 });
  });

  it.each([
    [staffTheme, 1], [staffTheme, 1.3], [staffTheme, 3.571], [customerTheme, 1], [customerTheme, 1.3], [themeForScript(customerTheme, "indic"), 1],
  ] as const)("stands on a loading row's bar of the same height, so the list lands in place (%#)", async (theme, fontScale) => {
    await textSize(fontScale);
    await themed(<Row subtitle="Bus 1" title={NAME} />, theme);
    const line = (words: string) => Number(StyleSheet.flatten(screen.getByText(words).props.style).lineHeight) * fontScale;
    const real = [line(NAME), line("Bus 1")];

    await themed(<PlaceholderRows rows={1} />, theme);
    const bars: number[] = [];
    const visit = (node: Node) => {
      const { backgroundColor, height } = StyleSheet.flatten(node.props.style) ?? {};
      if (backgroundColor === theme.color.placeholder) bars.push(Number(height));
      for (const child of node.children) if (typeof child !== "string") visit(child as Node);
    };
    visit(screen.getByLabelText("Loading"));
    expect(bars).toHaveLength(2);
    // A bar is a whole number of points.
    bars.forEach((height, index) => expect(Math.abs(height - real[index]!)).toBeLessThanOrEqual(0.5));
  });
});

describe("RoundButton", () => {
  it("is as large as the theme's touch target", async () => {
    await themed(<RoundButton accessibilityLabel="Back" icon={{ ios: "chevron.left", md: "arrow_back" }} />, customerTheme);
    const button = screen.getByRole("button", { name: "Back" });
    const inner = button.children[0] as Node;
    expect(inner.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ height: 48, width: 48 })]));
  });
});

describe("a disabled round button", () => {
  it("has no ground and a quiet glyph, day and night, where an enabled one is raised with a link", async () => {
    const look = () => {
      const inner = screen.getByRole("button").children[0] as Node;
      const icon = inner.children[0] as Node;
      const { backgroundColor, opacity } = StyleSheet.flatten(inner.props.style);
      return { backgroundColor, glyph: icon.props.tintColor, opacity };
    };
    for (const theme of [staffTheme, staffDarkTheme]) {
      const { color } = theme;
      await themed(<RoundButton accessibilityLabel="Close" icon={{ ios: "xmark", md: "close" }} />, theme);
      expect(look()).toEqual({ backgroundColor: color.raised, glyph: color.link, opacity: 1 });
      await themed(<RoundButton accessibilityLabel="Close" disabled icon={{ ios: "xmark", md: "close" }} />, theme);
      expect(look()).toEqual({ backgroundColor: "transparent", glyph: color.quiet, opacity: 1 });
    }
  });
});

describe("Chip and Segmented", () => {
  it("reads chips as a radio group with the chosen one checked", async () => {
    const onPress = jest.fn();
    await themed(
      <ChipRow label="Currency">
        <Chip label="INR" onPress={onPress} selected />
        <Chip label="USD" onPress={onPress} selected={false} />
      </ChipRow>,
    );
    expect(screen.getByRole("radio", { name: "INR" })).toBeChecked();
    await fireEvent.press(screen.getByRole("radio", { name: "USD" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("keeps room round a chip's label that wraps, and stays a pill of one target's height while it does not", async () => {
    await themed(<Chip label="JC-TEST-001 · Example Cement Dealers" onPress={jest.fn()} selected />);
    const label = screen.getByText("JC-TEST-001 · Example Cement Dealers");
    const fill = StyleSheet.flatten(label.parent!.props.style);
    expect(fill.paddingVertical).toBeGreaterThanOrEqual(8);
    // One line at the normal text size still takes the target's height, no more.
    const line = StyleSheet.flatten(label.props.style).lineHeight as number;
    expect(line + 2 * (fill.paddingVertical as number) + 2 * (fill.borderWidth as number)).toBeLessThanOrEqual(staffTheme.minTarget);
    // Round ends on one line, corners that leave the words alone on two.
    expect(fill.borderRadius).toBeGreaterThanOrEqual(staffTheme.minTarget / 2);
    expect(fill.borderRadius).toBeLessThan(line + 2 * (fill.paddingVertical as number));
  });

  it("changes segment only when another one is chosen", async () => {
    const onChange = jest.fn();
    const options = [
      { label: "Here", value: "here" },
      { label: "Not here", value: "away" },
    ];
    await themed(<Segmented label="Show" onChange={onChange} options={options} value="here" />);
    await fireEvent.press(screen.getByRole("tab", { name: "Here" }));
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("tab", { name: "Not here" }));
    expect(onChange).toHaveBeenCalledWith("away");
  });
});

describe("Segmented thumb on the UI thread", () => {
  const VIEWS = [
    { label: "Plan", value: "plan" },
    { label: "Roster", value: "roster" },
    { label: "Hotels", value: "hotels" },
  ] as const;
  type View = (typeof VIEWS)[number]["value"];

  type Shared = { get: () => unknown };
  const reanimated = jest.requireMock<{ useSharedValue: (initial: unknown) => Shared }>("react-native-reanimated");

  /** The thumb's shared value: Segmented makes it before its options make their press values. */
  function watchThumb() {
    const made: Shared[] = [];
    const original = reanimated.useSharedValue;
    jest.spyOn(reanimated, "useSharedValue").mockImplementation((initial: unknown) => {
      const value = original(initial);
      if (!made.includes(value)) made.push(value);
      return value;
    });
    return () => made[0]?.get();
  }

  const segmented = (value: View, onChange: (view: View) => void) => (
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider theme={staffTheme}>
        <Segmented label="Trip pack section" onChange={onChange} options={[...VIEWS]} value={value} />
      </ThemeProvider>
    </SafeAreaProvider>
  );

  afterEach(() => jest.restoreAllMocks());

  it("moves the thumb on the press, before the screen hears of the change", async () => {
    const thumb = watchThumb();
    const seen: unknown[] = [];
    const onChange = jest.fn((_view: View) => seen.push(thumb()));
    await render(segmented("plan", onChange));
    expect(thumb()).toBe(0);

    await fireEvent.press(screen.getByRole("tab", { name: "Hotels" }));

    expect(onChange).toHaveBeenCalledWith("hotels");
    // Already at the new option when onChange runs, so the slide never waits for the section render.
    expect(seen).toEqual([2]);
    expect(thumb()).toBe(2);
  });

  it("leaves the thumb alone when the chosen option is pressed again", async () => {
    const thumb = watchThumb();
    const onChange = jest.fn();
    await render(segmented("roster", onChange));

    await fireEvent.press(screen.getByRole("tab", { name: "Roster" }));

    expect(onChange).not.toHaveBeenCalled();
    expect(thumb()).toBe(1);
  });

  it("follows a value the screen sets itself", async () => {
    const thumb = watchThumb();
    const { rerender } = await render(segmented("plan", jest.fn()));

    await rerender(segmented("hotels", jest.fn()));

    expect(thumb()).toBe(2);
  });
});

describe("HoldButton", () => {
  const hold = (onCommit: () => void, extra: { busy?: boolean; hold?: boolean } = {}) =>
    themed(<HoldButton holdLabel="Hold to save" label="Save expense" onCommit={onCommit} testID="save" {...extra} />);

  beforeEach(() => jest.mocked(Haptics.impactAsync).mockClear());

  it("commits when the hold completes, with a light haptic as the finger lands", async () => {
    const onCommit = jest.fn();
    await hold(onCommit);
    expect(getByGestureTestId("save-hold").config.minDurationMs).toBe(1500);
    const finger = createGestureController(getByGestureTestId("save-hold"));
    await act(async () => finger.begin());
    expect(Haptics.impactAsync).toHaveBeenCalledWith("light");
    expect(onCommit).not.toHaveBeenCalled();
    await act(async () => {
      finger.activate();
      finger.end();
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("keeps the fill under reduced motion: it fills over the hold and drains, never jumping to full", async () => {
    // Reanimated's default (ReduceMotion.System) ends a timing at once under reduced motion: the
    // whole button turned the fill's colour as the finger landed. The fill is a progress bar, so
    // it opts out (F8).
    const reduced = jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    const timing = jest.spyOn(Reanimated, "withTiming");
    try {
      await hold(jest.fn());
      const finger = createGestureController(getByGestureTestId("save-hold"));
      await act(async () => finger.begin());
      expect(timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 1500, reduceMotion: Reanimated.ReduceMotion.Never }));
      await act(async () => finger.fail());
      expect(timing).toHaveBeenCalledWith(0, expect.objectContaining({ duration: 200, reduceMotion: Reanimated.ReduceMotion.Never }));
    } finally {
      reduced.mockRestore();
      timing.mockRestore();
    }
  });

  it("does nothing when let go before the hold completes", async () => {
    const onCommit = jest.fn();
    await hold(onCommit);
    const finger = createGestureController(getByGestureTestId("save-hold"));
    await act(async () => {
      finger.begin();
      finger.fail();
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("is a plain button for a screen reader: activate commits at once", async () => {
    const onCommit = jest.fn();
    await hold(onCommit);
    const button = screen.getByRole("button", { name: "Save expense" });
    expect(button.props.accessibilityActions).toEqual([{ name: "activate" }]);
    expect(screen.getByText("Hold to save")).toBeOnTheScreen();
    await act(async () => fireEvent(button, "accessibilityAction", { nativeEvent: { actionName: "activate" } }));
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("acts on a tap, under its plain label, when no hold is asked for", async () => {
    const onCommit = jest.fn();
    await hold(onCommit, { hold: false });
    expect(screen.queryByText("Hold to save")).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Save expense" }));
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("takes no hold and no activate while busy", async () => {
    const onCommit = jest.fn();
    await hold(onCommit, { busy: true });
    expect(getByGestureTestId("save-hold").config.enabled).toBe(false);
    await act(async () => fireEvent(screen.getByRole("button", { name: "Save expense" }), "accessibilityAction", { nativeEvent: { actionName: "activate" } }));
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("TextField", () => {
  it("labels the input and reads its hint", async () => {
    await themed(<TextField hint="As on the passport" label="Full name" />);
    expect(screen.getByLabelText("Full name").props.accessibilityHint).toBe("As on the passport");
  });

  it("tells a screen reader a refused entry is invalid, ahead of the field's own hints, and stops once it is valid", async () => {
    const hint = () => screen.getByLabelText("Full name").props.accessibilityHint;
    await themed(<TextField accessibilityHint="Double-tap to edit." hint="As on the passport" invalid label="Full name" />);
    expect(hint()).toBe("Invalid entry. As on the passport Double-tap to edit.");
    await themed(<TextField invalid label="Full name" />);
    expect(hint()).toBe("Invalid entry.");
    await themed(<TextField accessibilityHint="Double-tap to edit." hint="As on the passport" label="Full name" />);
    expect(hint()).toBe("As on the passport Double-tap to edit.");
    await themed(<TextField label="Full name" />);
    expect(hint()).toBeUndefined();
  });

  it("draws a refused entry's border in the danger colour, focused or not, and the normal one once it is valid (I21)", async () => {
    const border = () => {
      let node = screen.getByLabelText("Password").parent;
      while (node && !(node.props.style && "borderColor" in node.props.style)) node = node.parent;
      return node?.props.style.borderColor;
    };
    await themed(<TextField invalid label="Password" />);
    expect(border()).toBe(staffTheme.color.danger);
    await act(async () => fireEvent(screen.getByLabelText("Password"), "focus"));
    expect(border()).toBe(staffTheme.color.danger);
    await themed(<TextField label="Password" />);
    await act(async () => fireEvent(screen.getByLabelText("Password"), "focus"));
    expect(border()).toBe(staffTheme.color.link);
  });
});

describe("people and states", () => {
  it("writes initials from the first and last names", () => {
    expect(initials("Aanya  Ruth Testguest")).toBe("AT");
    expect(initials("Mira")).toBe("M");
  });

  it("sets initials in ink on the pale fill, and in navy on a light disc over navy", async () => {
    const letters = () => screen.getByText("AE", { includeHiddenElements: true });
    for (const theme of [staffTheme, staffDarkTheme]) {
      await themed(<Avatar name="Asha Example" />, theme);
      expect(StyleSheet.flatten(letters().props.style).color).toBe(theme.color.ink);
      expect(letters().parent?.props.style.backgroundColor).toBe(theme.color.fill);
      await themed(<Avatar name="Asha Example" tone="dark" />, theme);
      expect(StyleSheet.flatten(letters().props.style).color).toBe(theme.color.navy);
      expect(letters().parent?.props.style.backgroundColor).toBe(theme.color.onNavy);
    }
  });

  it("shows a face on a pale fill, day and night, where the usual disc is the fill's own colour", async () => {
    const letters = () => screen.getByText("AE", { includeHiddenElements: true });
    for (const theme of [staffTheme, staffDarkTheme]) {
      const { fill, ink, paper, raised } = theme.color;
      await themed(<Avatar name="Asha Example" tone="onFill" />, theme);
      const disc = String(letters().parent?.props.style.backgroundColor);
      expect(disc).toBe(raised);
      expect(StyleSheet.flatten(letters().props.style).color).toBe(ink);
      expect(contrast(ink, disc)).toBeGreaterThanOrEqual(4.5);
      // It stands off the fill at least as well as the usual disc stands off the page.
      expect(contrast(disc, fill)).toBeGreaterThanOrEqual(Math.min(contrast(fill, paper), contrast(fill, raised)) - 0.001);
    }
  });

  it("draws a card's edge round the slices of a long list and never across a seam", async () => {
    const edges = async (first: boolean, last: boolean) => {
      await themed(
        <ListCardCell first={first} last={last}>
          <Text>Guest</Text>
        </ListCardCell>,
      );
      const { borderBottomWidth, borderColor, borderLeftWidth, borderRightWidth, borderTopWidth } = screen.getByText("Guest").parent?.props.style as Record<string, unknown>;
      expect(borderColor).toBe(staffTheme.color.edge);
      return [borderTopWidth, borderRightWidth, borderBottomWidth, borderLeftWidth];
    };
    expect(await edges(true, false)).toEqual([1, 1, 0, 1]);
    expect(await edges(false, false)).toEqual([0, 1, 0, 1]);
    expect(await edges(false, true)).toEqual([0, 1, 1, 1]);
    // Every slice but the last runs 1 pt on under the next one, and takes no extra room for it.
    const tuck = () => screen.getByText("Guest").parent?.props.style as Record<string, unknown>;
    expect(tuck()).toMatchObject({ marginBottom: 0 });
    await edges(true, false);
    expect(tuck()).toMatchObject({ marginBottom: -1, paddingBottom: 1 });
  });

  it("reads a quiet state and a loading card as one element each", async () => {
    await themed(
      <>
        <QuietState good text="Everyone is here" />
        <PlaceholderRows rows={2} />
      </>,
    );
    expect(screen.getByLabelText("Everyone is here")).toBeOnTheScreen();
    expect(screen.getByLabelText("Loading")).toBeOnTheScreen();
  });

  it("opens a message screen with its title, the small line under it, and its actions", async () => {
    await themed(
      <MessageScreen actions={null} detail="Ask the office" icon={{ ios: "lock", md: "lock" }} kicker="Citius" text="This account is not staff." title="Not here" />,
    );
    expect(screen.getByRole("header")).toHaveTextContent("Not hereCitius");
    expect(screen.getByText("Ask the office")).toBeOnTheScreen();
  });
});
