import { stackMotion } from "./stack-motion";

describe("the root stacks' motion", () => {
  it("keeps the platform's own push and pop, and its back gesture, by default", () => {
    expect(stackMotion(false)).toEqual({ animation: "default" });
  });

  it("cross-fades every push and pop under reduced motion", () => {
    expect(stackMotion(true)).toEqual({ animation: "fade" });
  });
});
