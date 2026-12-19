import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { shownMatch, type PinMatch } from "./match-chip";

export type TeamPin = FunctionReturnType<typeof api.teamPins.list>[number];
export type MatchPin = FunctionReturnType<typeof api.matchPins.list>[number];

/**
 * Un chip della fila: una partita (con una o due squadre pinnate, nel derby) o una squadra senza partite in programma.
 * Il chip di un pin di partita (`/partite`) non ha squadre pinnate: ha `matchPin`.
 */
export type TeamChip = { key: string; pins: TeamPin[]; match: PinMatch | null; matchPin?: MatchPin };

/**
 * I chip della fila adesso, nell'ordine dei pin. Due squadre pinnate che mostrano la stessa partita
 * (un derby) stanno in un solo chip; contano comunque come due pin. Prima e dopo il derby ognuna ha il suo.
 */
export function teamChips(pins: TeamPin[], now: number): TeamChip[] {
  const chips: TeamChip[] = [];
  const byEvent = new Map<string, TeamChip>();
  for (const pin of pins) {
    const match = shownMatch(pin, now);
    const shared = match ? byEvent.get(match.eventId) : undefined;
    if (shared) {
      shared.pins.push(pin);
      continue;
    }
    const chip: TeamChip = { key: match?.eventId ?? `team-${pin.team.teamId}`, pins: [pin], match };
    if (match) byEvent.set(match.eventId, chip);
    chips.push(chip);
  }
  return chips;
}

/**
 * Tutti i chip della fila: prima quelli delle squadre, poi le partite pinnate da `/partite`, nell'ordine dei pin.
 * Una partita pinnata che il chip di una squadra mostra già non si ripete (resta pinnata e torna se la squadra si toglie).
 */
export function pinChips(teamPins: TeamPin[], matchPins: MatchPin[], now: number): TeamChip[] {
  const chips = teamChips(teamPins, now);
  const shown = new Set(chips.flatMap((chip) => (chip.match ? [chip.match.eventId] : [])));
  for (const pin of matchPins) {
    if (shown.has(pin.match.eventId)) continue;
    shown.add(pin.match.eventId);
    chips.push({ key: pin.match.eventId, pins: [], match: pin.match, matchPin: pin });
  }
  return chips;
}
