import { describe, expect, it } from "vitest";
import { lastPage, mediaPage } from "./media-pages";

const ten = Array.from({ length: 10 }, (_, i) => i);

describe("mediaPage", () => {
  it("la prima pagina è l'anteprima dei 4 più recenti", () => {
    expect(mediaPage(ten, 0, false)).toEqual({ shown: [0, 1, 2, 3], hasPrev: false, hasNext: true, needsMore: false });
  });

  it("l'ultima pagina può essere più corta e non va avanti", () => {
    expect(mediaPage(ten, 2, false)).toMatchObject({ shown: [8, 9], hasPrev: true, hasNext: false });
  });

  it("se il server ne ha altri si va avanti anche oltre quelli scaricati, e li si chiede in anticipo", () => {
    expect(mediaPage([0, 1, 2, 3, 4], 0, true)).toMatchObject({ hasNext: true, needsMore: true });
    expect(mediaPage(ten, 0, true)).toMatchObject({ needsMore: false });
    expect(mediaPage(ten, 1, true)).toMatchObject({ needsMore: true });
  });

  it("senza media non c'è niente da sfogliare", () => {
    expect(mediaPage([], 0, false)).toEqual({ shown: [], hasPrev: false, hasNext: false, needsMore: false });
  });
});

describe("lastPage", () => {
  it("dice qual è l'ultima pagina con dei media", () => {
    expect(lastPage(0)).toBe(0);
    expect(lastPage(4)).toBe(0);
    expect(lastPage(5)).toBe(1);
    expect(lastPage(10)).toBe(2);
  });
});
