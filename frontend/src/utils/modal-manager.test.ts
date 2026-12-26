import { describe, expect, it } from "vitest";

import {
  getOpenModalCount,
  isTopModalLayer,
  popModalLayer,
  pushModalLayer,
} from "./modal-manager";

describe("modal-manager", () => {
  it("tracks nested dialog layers so only the topmost modal handles Escape", () => {
    pushModalLayer("sheet-base");
    expect(isTopModalLayer("sheet-base")).toBe(true);
    expect(getOpenModalCount()).toBe(1);

    pushModalLayer("sheet-child");
    expect(isTopModalLayer("sheet-base")).toBe(false);
    expect(isTopModalLayer("sheet-child")).toBe(true);
    expect(getOpenModalCount()).toBe(2);

    popModalLayer("sheet-child");
    expect(isTopModalLayer("sheet-base")).toBe(true);
    expect(getOpenModalCount()).toBe(1);

    popModalLayer("sheet-base");
    expect(isTopModalLayer("sheet-base")).toBe(false);
    expect(getOpenModalCount()).toBe(0);
  });
});
