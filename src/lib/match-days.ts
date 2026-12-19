import { sixNextMorning } from "./match-chip";

/** Il giorno locale di `/partite`: oggi (0) o domani (1), da mezzanotte (inclusa) alla mezzanotte dopo (esclusa). */
export function dayRange(offset: number, now: number): { from: number; to: number } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() + offset);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { from: start.getTime(), to: end.getTime() };
}

/** Quando sparisce un pin di partita: le 6 del mattino dopo la partita, come il chip di una partita finita. */
export function matchPinExpiry(kickoff: number): number {
  return sixNextMorning(kickoff);
}

/** Lo stato di una riga della lista per la chat: pinnata, già mostrata dal chip di una squadra, o libera. */
export function rowPinState(
  match: { eventId: string; home: { teamId: string }; away: { teamId: string } },
  pinnedEventIds: ReadonlySet<string>,
  pinnedTeamIds: ReadonlySet<string>,
): "pinned" | "team" | "free" {
  if (pinnedTeamIds.has(match.home.teamId) || pinnedTeamIds.has(match.away.teamId)) return "team";
  return pinnedEventIds.has(match.eventId) ? "pinned" : "free";
}
