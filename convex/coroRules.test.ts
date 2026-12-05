import { describe, expect, it } from "vitest";
import { ANSWER_MAX, CORO_ROUNDS, cleanAnswer, parsePrompts, parseVerdicts, sameAnswer, verdictOf } from "./coroRules";

const prompts = (list: unknown[]) => JSON.stringify({ prompts: list });
const five = ["Un frutto", "Una città europea", "Un animale marino", "Uno sport con la palla", "Un film di Natale"];

describe("parsePrompts", () => {
  it("accetta esattamente le richieste di una partita, ripulite", () => {
    expect(parsePrompts(`ecco: ${prompts(five.map((p) => `  ${p}  `))}`)).toEqual(five);
  });

  it("rifiuta un numero sbagliato di richieste, doppioni e testi non validi", () => {
    expect(CORO_ROUNDS).toBe(5);
    expect(parsePrompts(prompts(five.slice(0, 4)))).toBeNull();
    expect(parsePrompts(prompts([...five.slice(0, 4), "un frutto"]))).toBeNull();
    expect(parsePrompts(prompts([...five.slice(0, 4), "Un"]))).toBeNull();
    expect(parsePrompts(prompts([...five.slice(0, 4), 42]))).toBeNull();
    expect(parsePrompts("niente JSON")).toBeNull();
  });
});

describe("parseVerdicts", () => {
  it("legge un giudizio per risposta, con il commento accorciato", () => {
    const raw = JSON.stringify({ verdicts: [{ valid: true, rarity: 42, note: "  rara   ma giusta " }, { valid: false, rarity: 0 }] });
    expect(parseVerdicts(raw, 2)).toEqual([{ valid: true, rarity: 42, note: "rara ma giusta" }, { valid: false, rarity: 0 }]);
  });

  it("rifiuta un numero sbagliato di giudizi o campi mancanti", () => {
    expect(parseVerdicts(JSON.stringify({ verdicts: [{ valid: true, rarity: 3 }] }), 2)).toBeNull();
    expect(parseVerdicts(JSON.stringify({ verdicts: [{ valid: "sì", rarity: 3 }] }), 1)).toBeNull();
    expect(parseVerdicts(JSON.stringify({ verdicts: [{ valid: true }] }), 1)).toBeNull();
  });
});

describe("verdictOf", () => {
  it("dà la rarità come punti, tra 1 e 100, solo alle risposte valide", () => {
    expect(verdictOf("mela", { valid: true, rarity: 0.2 }).points).toBe(1);
    expect(verdictOf("carambola", { valid: true, rarity: 87.6 }).points).toBe(88);
    expect(verdictOf("durian", { valid: true, rarity: 140 }).points).toBe(100);
    expect(verdictOf("sedia", { valid: false, rarity: 70, note: "Non è un frutto" })).toEqual({ answer: "sedia", valid: false, points: 0, note: "Non è un frutto" });
  });

  it("non dà punti a chi non ha risposto", () => {
    expect(verdictOf("", { valid: true, rarity: 90 })).toEqual({ answer: "", valid: false, points: 0 });
  });
});

describe("risposte", () => {
  it("si ripuliscono e si accorciano", () => {
    expect(cleanAnswer("  fico   d'india ")).toBe("fico d'india");
    expect(cleanAnswer("x".repeat(ANSWER_MAX + 10))).toHaveLength(ANSWER_MAX);
  });

  it("sono uguali senza badare a maiuscole, accenti e punteggiatura", () => {
    expect(sameAnswer("Perù", "peru!")).toBe(true);
    expect(sameAnswer("Fico d'India", "fico dindia")).toBe(true);
    expect(sameAnswer("mela", "pera")).toBe(false);
    expect(sameAnswer("", "")).toBe(false);
  });
});
