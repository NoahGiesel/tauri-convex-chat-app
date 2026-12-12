import { describe, expect, it } from "vitest";
import { stripPreviewedLinks } from "./link-strip";

const A = "https://example.com/a";
const B = "https://example.com/b";

describe("stripPreviewedLinks", () => {
  it("hides a message that is only a previewed link", () => {
    expect(stripPreviewedLinks(A, new Set([A]))).toBe("");
    expect(stripPreviewedLinks(`  ${A}\n`, new Set([A]))).toBe("");
  });

  it("removes previewed links at the start or end and keeps the words", () => {
    expect(stripPreviewedLinks(`look at this ${A}`, new Set([A]))).toBe("look at this");
    expect(stripPreviewedLinks(`${A} so good`, new Set([A]))).toBe("so good");
    expect(stripPreviewedLinks(`${A} ${B}`, new Set([A, B]))).toBe("");
  });

  it("keeps links in the middle of a sentence and links without a card", () => {
    expect(stripPreviewedLinks(`see ${A} now`, new Set([A]))).toBe(`see ${A} now`);
    expect(stripPreviewedLinks(`look ${A}`, new Set())).toBe(`look ${A}`);
    expect(stripPreviewedLinks(`look ${A} ${B}`, new Set([B]))).toBe(`look ${A}`);
  });

  it("keeps trailing punctuation that is not part of the link", () => {
    expect(stripPreviewedLinks(`wow ${A}!`, new Set([A]))).toBe(`wow ${A}!`);
  });
});
