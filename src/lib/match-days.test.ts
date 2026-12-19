import { describe, expect, it } from "vitest";
import { dayRange, matchPinExpiry, rowPinState } from "./match-days";

describe("il giorno della lista di /partite", () => {
  it("oggi va da mezzanotte locale alla mezzanotte dopo, domani il giorno seguente", () => {
    const now = new Date(2026, 10, 8, 15, 30).getTime();
    expect(dayRange(0, now)).toEqual({ from: new Date(2026, 10, 8).getTime(), to: new Date(2026, 10, 9).getTime() });
    expect(dayRange(1, now)).toEqual({ from: new Date(2026, 10, 9).getTime(), to: new Date(2026, 10, 10).getTime() });
  });

  it("un pin di partita scade alle 6 del mattino dopo la partita", () => {
    expect(matchPinExpiry(new Date(2026, 10, 8, 20, 45).getTime())).toBe(new Date(2026, 10, 9, 6).getTime());
    // Dopo mezzanotte: la mattina stessa, se la partita finisce prima delle 6.
    expect(matchPinExpiry(new Date(2026, 10, 9, 1, 0).getTime())).toBe(new Date(2026, 10, 9, 6).getTime());
  });
});

describe("lo stato di una riga della lista", () => {
  const match = { eventId: "7", home: { teamId: "109" }, away: { teamId: "111" } };
  it("pinnata, mostrata da una squadra pinnata, o libera", () => {
    expect(rowPinState(match, new Set(["7"]), new Set())).toBe("pinned");
    expect(rowPinState(match, new Set(["7"]), new Set(["111"]))).toBe("team");
    expect(rowPinState(match, new Set(), new Set())).toBe("free");
  });
});
