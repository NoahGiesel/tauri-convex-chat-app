/** Comandi che si scrivono nel campo del messaggio, come `/giphy gatti`. */
export const COMMANDS = [
  { name: "me", description: "composer.cmdMe" },
  { name: "code", description: "composer.cmdCode" },
  { name: "pre", description: "composer.cmdPre" },
  { name: "giphy", description: "composer.cmdGiphy" },
  { name: "spoiler", description: "composer.cmdSpoiler" },
  { name: "quote", description: "composer.cmdQuote" },
  { name: "random", description: "composer.cmdRandom" },
  { name: "flip", description: "composer.cmdFlip" },
  { name: "ask", description: "composer.cmdAsk" },
  { name: "idea-validator", description: "composer.cmdIdeaValidator" },
  { name: "stone-paper-scissors", description: "composer.cmdGame" },
  { name: "quiz3", description: "composer.cmdQuiz3" },
  { name: "quiz5", description: "composer.cmdQuiz5" },
  { name: "wordle", description: "composer.cmdWordle" },
  { name: "coro", description: "composer.cmdCoro" },
  { name: "geo", description: "composer.cmdGeo" },
  { name: "calcio", description: "composer.cmdCalcio" },
  { name: "partite", description: "composer.cmdPartite" },
] as const;

export type CommandName = (typeof COMMANDS)[number]["name"];

/** Comandi che si usano solo in una chat diretta (sono sfide 1 contro 1). */
export const DIRECT_ONLY: ReadonlySet<string> = new Set<CommandName>(["stone-paper-scissors", "quiz3", "quiz5", "wordle", "geo", "coro", "calcio", "partite"]);

const NAMES: ReadonlySet<string> = new Set(COMMANDS.map((c) => c.name));

/**
 * Se il messaggio inizia con un comando conosciuto (come quelli di /ask e /idea-validator, che restano nel testo),
 * separa il comando dal resto, così si può mostrare evidenziato. Un "/qualcosa" che non è un comando resta testo normale.
 */
export function splitCommand(body: string): { command: string; rest: string } | null {
  const match = /^\/([\w-]+)(?=\s|$)/.exec(body);
  if (!match || !NAMES.has(match[1].toLowerCase())) return null;
  return { command: match[0], rest: body.slice(match[0].length) };
}
