import { describe, expect, it } from "vitest";
import { parseBlocks, splitDashboard } from "./markdown-blocks";

describe("parseBlocks", () => {
  it("riconosce titoli, elenchi e paragrafi", () => {
    expect(parseBlocks("## Titolo\n- uno\n  - due\ntesto")).toEqual([
      { type: "heading", text: "Titolo" },
      { type: "bullet", text: "uno", depth: 0 },
      { type: "bullet", text: "due", depth: 1 },
      { type: "paragraph", text: "testo" },
    ]);
  });

  it("legge una tabella con intestazione e separatore", () => {
    expect(parseBlocks("| Nome | Prezzo |\n|---|:---:|\n| Rover | €15 |\n| Wag | €20 |\ndopo")).toEqual([
      { type: "table", header: ["Nome", "Prezzo"], rows: [["Rover", "€15"], ["Wag", "€20"]] },
      { type: "paragraph", text: "dopo" },
    ]);
  });

  it("il testo dopo l'ultima barra di una riga (le fonti) va nell'ultima colonna", () => {
    expect(parseBlocks("| A | B |\n|---|---|\n| x | y | [fonte 1](https://x.it)")).toEqual([
      { type: "table", header: ["A", "B"], rows: [["x", "y [fonte 1](https://x.it)"]] },
    ]);
  });

  it("una riga con le barre ma senza separatore resta un paragrafo", () => {
    expect(parseBlocks("| solo questa |")).toEqual([{ type: "paragraph", text: "| solo questa |" }]);
  });

  it("legge i riquadri kpi e le barre del grafico", () => {
    const text = "```kpi\nMercato: €2,1 mld\nCompetitor diretti: 4\n```\n```chart\nOriginalità: 6/10\nDomanda: 7.5\nTroppo: 14/10\nnon valida\n```";
    expect(parseBlocks(text)).toEqual([
      { type: "kpi", items: [{ label: "Mercato", value: "€2,1 mld" }, { label: "Competitor diretti", value: "4" }] },
      {
        type: "chart",
        bars: [
          { label: "Originalità", value: 6, max: 10 },
          { label: "Domanda", value: 7.5, max: 10 },
          { label: "Troppo", value: 10, max: 10 },
        ],
      },
    ]);
  });

  it("un blocco recintato sconosciuto, o senza righe valide, diventa codice", () => {
    expect(parseBlocks("```js\nconst a = 1;\n```")).toEqual([{ type: "code", text: "const a = 1;" }]);
    expect(parseBlocks("```chart\nniente numeri\n```")).toEqual([{ type: "code", text: "niente numeri" }]);
  });

  it("il testo dopo la chiusura del blocco (le fonti) resta come paragrafo", () => {
    expect(parseBlocks("```kpi\nA: 1\n``` [fonte 1](https://x.it)\n## Dopo")).toEqual([
      { type: "kpi", items: [{ label: "A", value: "1" }] },
      { type: "paragraph", text: "[fonte 1](https://x.it)" },
      { type: "heading", text: "Dopo" },
    ]);
  });

  it("un blocco non chiuso arriva fino in fondo", () => {
    expect(parseBlocks("```kpi\nScore: 6/10")).toEqual([{ type: "kpi", items: [{ label: "Score", value: "6/10" }] }]);
  });
});

describe("splitDashboard", () => {
  const answer = "## Dashboard\n```kpi\nScore: 6/10\n```\n\n## 1. Originalità\n- testo\n## 2. Rischi\n- altro";

  it("separa il primo capitolo, se contiene statistiche o grafici", () => {
    expect(splitDashboard(answer)).toEqual({
      dashboard: "## Dashboard\n```kpi\nScore: 6/10\n```",
      rest: "## 1. Originalità\n- testo\n## 2. Rischi\n- altro",
    });
  });

  it("senza dashboard all'inizio lascia tutto il testo", () => {
    const plain = "## 1. Originalità\n- testo\n## 2. Rischi\n- altro";
    expect(splitDashboard(plain)).toEqual({ dashboard: "", rest: plain });
    const intro = "Premessa\n## Dashboard\n```kpi\nA: 1\n```\n## 1. X";
    expect(splitDashboard(intro)).toEqual({ dashboard: "", rest: intro });
  });
});
