import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { AccessibilityInfo, Dimensions, Pressable, StyleSheet, Text as RNText, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AvatarStack, DarkGlass, NightPoster, PlaneSeal, posterPlanesReach, Raised, SignalMeter, StateShape, TitlePlane, UpNextCard, Wordmark } from "./field";
import { PageTitle, SectionTitle } from "./layout";
import { faceStyle, StatusPill, ThemeProvider } from "./primitives";
import { customerTheme, staffTheme, staffDarkTheme, themeForScript } from "./tokens";
import { capTop } from "./type-metrics";

const metrics = { frame: { height: 844, width: 390, x: 0, y: 0 }, insets: { bottom: 34, left: 0, right: 0, top: 47 } };
const themed = async (node: ReactElement, theme = staffTheme) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider theme={theme}>{node}</ThemeProvider>
    </SafeAreaProvider>,
  );

type Node = ReturnType<typeof screen.getByTestId>;
const flat = (node: Node | null) => StyleSheet.flatten(node?.props.style) ?? {};

describe("status as a shape", () => {
  it("says a status with a shape and its word, on no filled pill", async () => {
    await themed(
      <>
        <StatusPill kind="good" label="Received" />
        <StatusPill kind="neutral" label="Waiting" />
        <StatusPill kind="danger" label="Refused" />
      </>,
    );
    for (const label of ["Received", "Waiting", "Refused"]) {
      const status = screen.getByLabelText(label);
      expect(flat(status).backgroundColor).toBeUndefined();
      expect(screen.getByText(label)).toBeOnTheScreen();
    }
    // Good is a success disc; waiting a dashed ring with no fill.
    const good = screen.getByLabelText("Received").children[0] as Node;
    expect(flat(good).backgroundColor).toBe(staffTheme.color.success);
    const waiting = screen.getByLabelText("Waiting").children[0] as Node;
    expect(flat(waiting)).toMatchObject({ borderStyle: "dashed" });
    expect(flat(waiting).backgroundColor).toBeUndefined();
  });

  it("draws done, now and still to come as three shapes a screen reader skips", async () => {
    await themed(
      <>
        <View testID="done">
          <StateShape kind="done" />
        </View>
        <View testID="now">
          <StateShape kind="now" />
        </View>
        <View testID="todo">
          <StateShape kind="todo" />
        </View>
      </>,
    );
    const shape = (id: string) => screen.getByTestId(id).children[0] as Node;
    expect(flat(shape("done")).backgroundColor).toBe(staffTheme.color.success);
    expect(flat(shape("now"))).toMatchObject({ borderTopColor: staffTheme.color.nowMark, borderRightColor: staffTheme.color.nowMark });
    expect(flat(shape("now")).backgroundColor).toBeUndefined();
    expect(flat(shape("todo"))).toMatchObject({ borderColor: staffTheme.color.pending, borderStyle: "dashed" });
    for (const id of ["done", "now", "todo"]) expect(shape(id).props.importantForAccessibility).toBe("no-hide-descendants");
  });

  it("lights as many of the signal meter's bars as its level", async () => {
    await themed(
      <View testID="meter">
        <SignalMeter color="#3b6b1e" level={2} />
      </View>,
    );
    const bars = (screen.getByTestId("meter").children[0] as Node).children as Node[];
    expect(bars.map((bar) => flat(bar).backgroundColor)).toEqual(["#3b6b1e", "#3b6b1e", staffTheme.color.tickOff]);
  });
});

describe("the up-next card", () => {
  const card = (padding?: number) => (
    <UpNextCard
      action={{ icon: { ios: "map", md: "map" }, label: "Directions", onPress: jest.fn() }}
      figure="15:30"
      figureNote="in 40 min"
      label="Up next"
      live
      meta="Day 3 · Fri, 11 Dec"
      padding={padding}
      people={{ more: "+297", names: ["Asha Example", "Kiran Example"] }}
      testID="up-next"
      title="Coach to Gulmarg"
    />
  );

  it("reads the time, its note, the title and the day as one element, with its action apart", async () => {
    const onPress = jest.fn();
    await themed(
      <UpNextCard action={{ icon: { ios: "map", md: "map" }, label: "Directions", onPress }} figure="15:30" figureNote="in 40 min" label="Up next" title="Coach to Gulmarg" />,
    );
    expect(screen.getByText("15:30")).toBeOnTheScreen();
    expect(screen.getByText("in 40 min")).toBeOnTheScreen();
    let words: Node | null = screen.getByText("Coach to Gulmarg");
    while (words && words.props.accessible !== true) words = words.parent;
    expect(words).not.toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Directions" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("keeps a section's title on the baseline its action sits on", async () => {
    await themed(<SectionTitle action={{ label: "See all", onPress: jest.fn() }}>Updates</SectionTitle>);
    expect(flat(screen.getByText("Updates")).alignSelf).toBe("baseline");
  });

  it("is the resting card, 20 round its words unless it is given more room", async () => {
    await themed(card());
    const raised = flat(screen.getByTestId("up-next"));
    expect(raised).toMatchObject({ backgroundColor: staffTheme.color.raised, borderRadius: 24, boxShadow: staffTheme.elevation.rest, padding: 20 });

    await themed(card(27));
    expect(flat(screen.getByTestId("up-next"))).toEqual({ ...raised, padding: 27 });
  });

  it("sets its words in the approved sizes: the title 17/24, the label and the note 15/19, the action 15/21", async () => {
    const size = (words: string) => {
      const { fontSize, lineHeight } = flat(screen.getByText(words) as never);
      return `${fontSize}/${lineHeight}`;
    };
    for (const theme of [staffTheme, customerTheme]) {
      await themed(card(), theme);
      expect(["Coach to Gulmarg", "Up next", "in 40 min", "Directions"].map(size)).toEqual(["17/24", "15/19", "15/19", "15/21"]);
    }
    // Hindi keeps its taller lines, so the marks above and below a word are not cut.
    await themed(card(), themeForScript(customerTheme, "indic"));
    expect(["Coach to Gulmarg", "Up next", "in 40 min", "Directions"].map(size)).toEqual(["17/30", "15/26", "15/26", "15/26"]);
  });

  it("sets a time in the figure face and a day in the title face, on the note's baseline", async () => {
    await themed(card());
    const { figure } = staffTheme.type;
    expect(flat(screen.getByText("15:30"))).toMatchObject({ ...faceStyle(staffTheme.figures.figure), fontSize: figure.fontSize, lineHeight: figure.lineHeight });

    const { dayTitle } = staffTheme.type;
    for (const day of ["Day 6", "दिन 6"]) {
      await themed(<UpNextCard figure={day} figureNote="Mon, 7 Dec" label="Up next" />);
      expect(flat(screen.getByText(day))).toMatchObject({ ...faceStyle(staffTheme.font.display), alignSelf: "baseline", fontSize: dayTitle.fontSize, lineHeight: dayTitle.lineHeight });
    }
  });

  it("stacks its people over its action at a large text size, so neither is squeezed", async () => {
    const window = Dimensions.get("window");
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 2 }, window: { ...window, fontScale: 2 } }));
    try {
      await themed(card());
      let foot: Node | null = screen.getByRole("button", { name: "Directions" });
      while (foot && flat(foot).justifyContent !== "space-between") foot = foot.parent;
      expect(flat(foot).flexDirection).toBe("column");
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });
});

describe("the avatar stack", () => {
  const rings = () => {
    const stack = screen.getByLabelText("3 still to mark") as unknown as { children: { children: Node[] }[] };
    return stack.children[0]!.children.map((ring) => flat(ring) as { borderRadius: number; marginLeft: number });
  };

  it("reads as one element with a label, and is hidden from a screen reader without one", async () => {
    await themed(<AvatarStack label="3 still to mark" more="3 to mark" names={["Asha Rao", "Bina Shah", "Chand Das"]} />);
    expect(screen.getByLabelText("3 still to mark").props.accessible).toBe(true);
    await themed(<AvatarStack more="+2" names={["Asha Rao"]} />);
    expect(screen.queryByText("+2")).toBeNull();
    expect(screen.getByText("+2", { includeHiddenElements: true })).toBeTruthy();
  });

  it("keeps the count inside its row, wrapping it rather than running off the card at large text (AX5 round 1)", async () => {
    await themed(<AvatarStack label="285 still to mark" more="285 to mark" names={["Asha Rao", "Bina Shah", "Chand Das"]} />);
    expect(flat(screen.getByLabelText("285 still to mark"))).toMatchObject({ flexDirection: "row", maxWidth: "100%" });
    expect(StyleSheet.flatten(screen.getByText("285 to mark", { includeHiddenElements: true }).props.style)).toMatchObject({ flexShrink: 1 });
  });

  it("grows each ring and its overlap with the face at a large text size, so the faces stay round", async () => {
    const window = Dimensions.get("window");
    const names = ["Asha Rao", "Bina Shah", "Chand Das"];
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
    try {
      await themed(<AvatarStack label="3 still to mark" names={names} />);
      expect(rings().map((ring) => ring.marginLeft)).toEqual([0, -8, -8]);
      await act(async () => Dimensions.set({ screen: { ...window, fontScale: 2 }, window: { ...window, fontScale: 2 } }));
      const grown = rings();
      expect(grown[0]!.borderRadius).toBeGreaterThan(28);
      expect(grown[1]!.marginLeft).toBe(-Math.round(grown[0]!.borderRadius / 3.5));
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });
});

describe("the field pieces", () => {
  it("gives Raised the resting shadow and no outline", async () => {
    await themed(<Raised testID="raised" />, customerTheme);
    const style = flat(screen.getByTestId("raised"));
    expect(style.boxShadow).toBe(customerTheme.elevation.rest);
    expect(style.borderWidth).toBeUndefined();
  });

  it("draws the night poster as a picture: a gradient ground under the two planes, hidden from a screen reader", async () => {
    await themed(
      <View testID="poster">
        <NightPoster />
      </View>,
      staffDarkTheme,
    );
    const poster = screen.getByTestId("poster").children[0] as Node;
    expect(poster.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(String(flat(poster).backgroundImage)).toMatch(/radial-gradient.*linear-gradient/);
  });

  it("sets the page title first, then the date under it, with the wordmark beside it", async () => {
    await themed(<PageTitle kicker="Friday, 11 December" title="Journeys" trailing={<RNText>citius</RNText>} />);
    const header = screen.getByRole("header", { name: "Journeys, Friday, 11 December" });
    const words = (header.children as Node[]).map((child) => child.props.children);
    expect(words).toEqual(["Journeys", "Friday, 11 December"]);
    expect(screen.getByText("citius")).toBeOnTheScreen();
  });

  it("puts what sits beside the title under it at a large text size, so the title keeps the width (AX: \"To/da/y\")", async () => {
    const window = Dimensions.get("window");
    const row = () => screen.getByRole("header", { name: "Today, Fri 11 Dec" }).parent as Node;
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
    try {
      await themed(<PageTitle kicker="Fri 11 Dec" title="Today" trailing={<RNText>Synced 14:48</RNText>} />);
      expect(flat(row()).flexDirection).toBe("row");
      await act(async () => Dimensions.set({ screen: { ...window, fontScale: 2.35 }, window: { ...window, fontScale: 2.35 } }));
      expect(flat(row()).flexDirection ?? "column").toBe("column");
      expect(flat(screen.getByRole("header", { name: "Today, Fri 11 Dec" })).flex).toBeUndefined();
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });
});

describe("round 1 pieces", () => {
  type Walk = { children?: Walk[] | null; props?: Record<string, unknown>; type?: string } | string;
  /** Every host node of one kind in the rendered tree (RNTL 14 has no type queries). */
  const hosts = (tree: Walk | Walk[] | null, type: string): Exclude<Walk, string>[] => {
    if (!tree || typeof tree === "string") return [];
    if (Array.isArray(tree)) return tree.flatMap((node) => hosts(node, type));
    return [...(tree.type === type ? [tree] : []), ...hosts(tree.children ?? null, type)];
  };

  it("draws the wordmark as one image read as Citius Holidays, ink on paper and white at night", async () => {
    const view = await themed(<Wordmark height={24} />);
    const mark = screen.getByLabelText("Citius Holidays");
    expect(flat(mark)).toMatchObject({ height: 24, width: Math.round((24 * 360) / 128) });
    const light = (mark.props.source as unknown);
    await view.rerender(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider theme={staffDarkTheme}>
          <Wordmark height={24} />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(screen.getByLabelText("Citius Holidays").props.source).not.toBe(light);
  });

  it("makes the navy map card solid under Reduce Transparency", async () => {
    const asked = jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(true);
    try {
      await themed(<DarkGlass testID="glass" />);
      await act(async () => undefined);
      expect(flat(screen.getByTestId("glass")).backgroundColor).toBe(staffTheme.color.navy);
    } finally {
      asked.mockResolvedValue(false);
    }
  });

  it("seals the pass with the logo's paper plane in a ring, hidden from a screen reader", async () => {
    const view = await themed(
      <View testID="seal">
        <PlaneSeal size={56} />
      </View>,
    );
    expect(hosts(view.toJSON() as Walk, "Image")).toHaveLength(1);
    const seal = screen.getByTestId("seal").children[0] as Node;
    expect(seal.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(flat(seal)).toMatchObject({ borderRadius: 28, height: 56, width: 56 });
  });

  it("keys faces apart when two people share a name, so both are drawn", async () => {
    const errors = jest.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await themed(<AvatarStack label="2 to mark" names={["Asha Rao", "Asha Rao"]} />);
      expect(screen.getAllByText("AR", { includeHiddenElements: true })).toHaveLength(2);
      expect(errors.mock.calls.filter(([message]) => /same key/.test(String(message)))).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it("draws the attention mark's \"!\" in navy on the orange, which reads on it", async () => {
    for (const theme of [staffTheme, staffDarkTheme]) {
      await themed(<StatusPill kind="attention" label="Check" />, theme);
      expect(flat(screen.getByText("!") as never).color).toBe(theme.color.onNowMark);
    }
  });

  it("keeps a button among the up-next card's lines reachable, outside the words read as one", async () => {
    const onPress = jest.fn();
    await themed(
      <UpNextCard figure="15:30" label="Up next" title="Coach to Gulmarg">
        <Pressable accessibilityLabel="Open the day" accessibilityRole="button" onPress={onPress} />
      </UpNextCard>,
    );
    let node: Node | null = screen.getByRole("button", { name: "Open the day" });
    for (node = node.parent; node; node = node.parent) expect(node.props.accessible).not.toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "Open the day" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("draws only the night when the poster's planes are scaled to nothing", async () => {
    const view = await themed(<NightPoster planes={0} />);
    expect(hosts(view.toJSON() as Walk, "Image")).toHaveLength(0);
    const full = await themed(<NightPoster />);
    expect(hosts(full.toJSON() as Walk, "Image")).toHaveLength(2);
  });

  it("measures how far the poster's planes reach in from its right edge, to the orange plane's nose", () => {
    // The orange plane sits 46 in from the edge at full size, its glyph 120 / 540 into a 200 pt image.
    expect(posterPlanesReach(1)).toBe(Math.round(46 + 200 * (1 - 120 / 540)));
    expect(posterPlanesReach(0.5)).toBe(Math.round((46 + 200 * (1 - 120 / 540)) * 0.5));
    expect(posterPlanesReach(0)).toBe(0);
  });

  it("puts the title plane's top on the capitals' top line, a third of the type's size", async () => {
    const { fontSize, lineHeight } = customerTheme.type.display;
    const window = Dimensions.get("window");
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
    try {
      await themed(
        <View testID="plane">
          <TitlePlane variant="display" />
        </View>,
        customerTheme,
      );
      const plane = () => flat(screen.getByTestId("plane").children[0] as Node) as { height: number; marginTop: number };
      const box = plane();
      expect(box.height).toBe(Math.round(fontSize / 3));
      expect(box.marginTop).toBe(Math.round(capTop(fontSize, lineHeight)));
      // At twice the size the title stops at 1.5 times, and the plane with it.
      await act(async () => Dimensions.set({ screen: { ...window, fontScale: 2 }, window: { ...window, fontScale: 2 } }));
      expect(plane().height).toBe(Math.round((fontSize * 1.5) / 3));
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });

  it("sets the wordmark's foot on the title's baseline", async () => {
    const window = Dimensions.get("window");
    await act(async () => Dimensions.set({ screen: { ...window, fontScale: 1 }, window: { ...window, fontScale: 1 } }));
    try {
      await themed(<PageTitle kicker="Friday" title="Journeys" trailing={<RNText>citius</RNText>} />);
      const row = screen.getByRole("header", { name: "Journeys, Friday" }).parent as Node;
      expect(flat(row).alignItems).toBe("baseline");
    } finally {
      await act(async () => Dimensions.set({ screen: window, window }));
    }
  });
});
