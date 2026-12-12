import { describe, expect, it } from "vitest";
import { scaleFontSizes } from "../../vite.config";
import { parseTypography } from "./app-font";

describe("scaleFontSizes", () => {
  it("scales px, rem, theme sizes and clamp", () => {
    expect(scaleFontSizes(".a{font-size:15px}")).toBe(".a{font-size:calc(15px * var(--font-scale, 1))}");
    expect(scaleFontSizes(".a{font-size: 0.8rem;}")).toBe(".a{font-size: calc(0.8rem * var(--font-scale, 1));}");
    expect(scaleFontSizes(".a{font-size:var(--text-sm)}")).toBe(".a{font-size:calc(var(--text-sm) * var(--font-scale, 1))}");
    expect(scaleFontSizes(".a{font-size:clamp(30px,4vw,44px)}")).toBe(".a{font-size:calc(clamp(30px,4vw,44px) * var(--font-scale, 1))}");
  });

  it("leaves relative sizes and already scaled ones alone", () => {
    for (const css of [".a{font-size:1em}", ".a{font-size:80%}", ".a{font-size:inherit}", ".a{font-size:calc(1px * var(--font-scale, 1))}"])
      expect(scaleFontSizes(css)).toBe(css);
  });

  it("does not touch the --font-size custom property name", () => {
    expect(scaleFontSizes(".a{--x-font-size:12px}")).toBe(".a{--x-font-size:12px}");
  });
});

describe("parseTypography", () => {
  it("falls back to the defaults on missing or broken data", () => {
    const fallback = { font: "manrope", size: "m", letterSpacing: 0 };
    expect(parseTypography(null)).toEqual(fallback);
    expect(parseTypography("{not json")).toEqual(fallback);
    expect(parseTypography(JSON.stringify({ font: "comic", size: "huge", letterSpacing: "2" }))).toEqual(fallback);
  });

  it("keeps valid choices and clamps the spacing to the slider", () => {
    expect(parseTypography(JSON.stringify({ font: "caveat", size: "xl", letterSpacing: 2.3 }))).toEqual({ font: "caveat", size: "xl", letterSpacing: 2.5 });
    expect(parseTypography(JSON.stringify({ font: "karla", size: "xs", letterSpacing: 99 })).letterSpacing).toBe(4);
  });
});
