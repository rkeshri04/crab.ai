import { describe, expect, it } from "vitest";
import { isAppleSignInEnabled, isLectureRoutingDisabled, isPlanEnabled } from "@/lib/flags";

describe.each([
  ["isPlanEnabled", isPlanEnabled],
  ["isAppleSignInEnabled", isAppleSignInEnabled],
])("%s", (_, isEnabled) => {
  it("is on only when set to true, in any case", () => {
    expect(isEnabled("TRUE")).toBe(true);
    expect(isEnabled(" true ")).toBe(true);
    for (const off of [undefined, "", "false", "1", "yes"]) expect(isEnabled(off)).toBe(false);
  });
});

describe("isLectureRoutingDisabled", () => {
  it("leaves routing on unless set to true", () => {
    expect(isLectureRoutingDisabled(" TRUE ")).toBe(true);
    for (const on of [undefined, "", "false", "1", "yes"]) expect(isLectureRoutingDisabled(on)).toBe(false);
  });
});
