import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { Chip, ChipRow, RoundButton, Segmented, TextField } from "./controls";
import { MessageScreen } from "./layout";
import { ThemeProvider } from "./primitives";
import { initials } from "./initials";
import { Avatar, Row } from "./rows";
import { PlaceholderRows } from "./skeleton";
import { QuietState } from "./states";
import { customerTheme, staffTheme } from "./tokens";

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

  it("makes the whole row one button when it can be pressed", async () => {
    const onPress = jest.fn();
    await themed(<Row onPress={onPress} subtitle="3 travellers" title="Bus 2" />);
    await fireEvent.press(screen.getByRole("button", { name: "Bus 2" }));
    expect(onPress).toHaveBeenCalledTimes(1);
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

describe("TextField", () => {
  it("labels the input and reads its hint", async () => {
    await themed(<TextField hint="As on the passport" label="Full name" />);
    expect(screen.getByLabelText("Full name").props.accessibilityHint).toBe("As on the passport");
  });
});

describe("people and states", () => {
  it("writes initials from the first and last names", () => {
    expect(initials("Aanya  Ruth Testguest")).toBe("AT");
    expect(initials("Mira")).toBe("M");
  });

  it("draws initials on the dark layer from its own tokens", async () => {
    await themed(<Avatar name="Asha Example" tone="dark" />);
    const letters = screen.getByText("AE", { includeHiddenElements: true });
    expect(letters.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ color: staffTheme.color.onDark })]));
    expect(letters.parent?.props.style).toEqual(expect.objectContaining({ backgroundColor: staffTheme.color.darkRaised }));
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

  it("opens a message screen with a heading and its actions", async () => {
    await themed(
      <MessageScreen actions={null} detail="Ask the office" icon={{ ios: "lock", md: "lock" }} kicker="Citius" text="This account is not staff." title="Not here" />,
    );
    expect(screen.getByRole("header")).toHaveTextContent("CitiusNot here");
    expect(screen.getByText("Ask the office")).toBeOnTheScreen();
  });
});
