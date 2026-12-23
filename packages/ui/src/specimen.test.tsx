import { render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { Specimen } from "./specimen";
import { customerThemes, staffThemes } from "./tokens";

const metrics = { frame: { height: 844, width: 390, x: 0, y: 0 }, insets: { bottom: 34, left: 0, right: 0, top: 47 } };

describe("specimen", () => {
  it("shows both schemes' colours and kits", async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <Specimen themes={staffThemes} />
      </SafeAreaProvider>,
    );
    expect(screen.getByText("Light")).toBeOnTheScreen();
    expect(screen.getByText("Dark")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: /Kit · light/ })).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: /Kit · dark/ })).toBeOnTheScreen();
    expect(screen.getAllByRole("button", { name: /spring/ })).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Raise the default ticker" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Raise the frequent ticker" })).toBeOnTheScreen();
  });

  it("sets each type role in Hindi too when given a sample", async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <Specimen hindi="बस 07:30" themes={customerThemes} />
      </SafeAreaProvider>,
    );
    expect(screen.getAllByText("बस 07:30")).toHaveLength(12);
  });
});
