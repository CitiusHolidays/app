import { act, renderHook } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";

import { useReducedTransparency } from "./use-reduced-transparency";

/** The change listener the hook registered, so a test can flip the setting as the system would. */
function listen() {
  const handlers: ((on: boolean) => void)[] = [];
  const remove = jest.fn();
  // Counted here: the preset's own mock keeps its calls from one test to the next.
  const add = jest.fn();
  jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((event: string, handler: (on: boolean) => void) => {
    add(event);
    handlers.push(handler);
    return { remove };
  }) as unknown as typeof AccessibilityInfo.addEventListener);
  return { add, flip: (on: boolean) => handlers.forEach((handler) => handler(on)), remove };
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("useReducedTransparency", () => {
  it("reads Reduce Transparency on iOS and follows it as it changes", async () => {
    const { add, flip, remove } = listen();
    jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(true);
    const { result, unmount } = await renderHook(() => useReducedTransparency());
    expect(add).toHaveBeenCalledWith("reduceTransparencyChanged");
    expect(result.current).toBe(true);
    await act(() => flip(false));
    expect(result.current).toBe(false);
    await act(() => flip(true));
    expect(result.current).toBe(true);
    await unmount();
    expect(remove).toHaveBeenCalled();
    // Leave the shared answer as the next test expects to find it.
    await act(() => flip(false));
  });

  it("keeps one listener for every reader, and lets go when the last one goes", async () => {
    const { add, remove } = listen();
    jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(false);
    // Listeners attached and not yet removed (Strict Mode may attach, let go and attach again).
    const attached = () => add.mock.calls.length - remove.mock.calls.length;
    const first = await renderHook(() => useReducedTransparency());
    const second = await renderHook(() => useReducedTransparency());
    expect(attached()).toBe(1);
    expect(first.result.current).toBe(false);
    expect(second.result.current).toBe(false);
    await first.unmount();
    expect(attached()).toBe(1);
    await second.unmount();
    expect(attached()).toBe(0);
  });

  it("stays see-through when the phone cannot answer", async () => {
    listen();
    jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockRejectedValue(new Error("not available"));
    const { result, unmount } = await renderHook(() => useReducedTransparency());
    expect(result.current).toBe(false);
    await unmount();
  });

  it("follows High contrast text on Android, which has no Reduce Transparency", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const { add, flip } = listen();
    const contrast = jest.spyOn(AccessibilityInfo, "isHighTextContrastEnabled").mockResolvedValue(true);
    const { result, unmount } = await renderHook(() => useReducedTransparency());
    expect(contrast).toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith("highTextContrastChanged");
    expect(result.current).toBe(true);
    await act(() => flip(false));
    expect(result.current).toBe(false);
    await unmount();
  });
});
