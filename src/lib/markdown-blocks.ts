/**
 * Divide il markdown delle risposte dell'AI in blocchi da mostrare: titoli, elenchi, paragrafi, tabelle
 * e due blocchi recintati nostri:
 *
 * ```kpi            riquadri di statistiche, una riga "Etichetta: valore" per riquadro
 * ```chart          barre orizzontali, una riga "Etichetta: 7/10" (o "Etichetta: 7", su 10) per barra
 *
 * Gli altri blocchi recintati (```qualcosa) si mostrano come testo a spaziatura fissa.
 */
export type Block =
  | { type: "heading"; text: string }
  | { type: "bullet"; text: string; depth: number }
  | { type: "paragraph"; text: string }
  | { type: "table"; header: string[]; rows: string[][] }
  | { type: "kpi"; items: { label: string; value: string }[] }
  | { type: "chart"; bars: { label: string; value: number; max: number }[] }
  | { type: "code"; text: string };

const FENCE = /^\s*```\s*([\w-]*)\s*$/;
const CLOSING_FENCE = /^\s*```/;
// Una riga di tabella inizia con "|" e ne ha almeno un'altra; dopo l'ultima ci può essere testo (le fonti aggiunte dal server).
const TABLE_ROW = /^\s*\|.*\|/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function cells(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

/** "Etichetta: valore" → le due parti (la prima ":" separa; senza ":" non è una riga valida). */
function labelValue(line: string): { label: string; value: string } | null {
  const at = line.indexOf(":");
  if (at <= 0) return null;
  const label = line.slice(0, at).replace(/^\s*[-*•]\s*/, "").trim();
  const value = line.slice(at + 1).trim();
  return label && value ? { label, value } : null;
}

function bar(line: string): { label: string; value: number; max: number } | null {
  const lv = labelValue(line);
  if (!lv) return null;
  const m = /^(-?\d+(?:[.,]\d+)?)\s*(?:\/\s*(\d+(?:[.,]\d+)?))?/.exec(lv.value);
  if (!m) return null;
  const value = Number(m[1].replace(",", "."));
  const max = m[2] ? Number(m[2].replace(",", ".")) : 10;
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return null;
  return { label: lv.label, value: Math.max(0, Math.min(value, max)), max };
}

export function parseBlocks(text: string): Block[] {
  const lines = text.split("\n");
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.trim() === "") continue;

    const fence = FENCE.exec(raw);
    if (fence) {
      const kind = fence[1].toLowerCase();
      const body: string[] = [];
      for (i++; i < lines.length && !CLOSING_FENCE.test(lines[i]); i++) body.push(lines[i]);
      const content = body.filter((l) => l.trim() !== "");
      const items = kind === "kpi" ? content.map(labelValue).filter((x) => x !== null) : [];
      const bars = kind === "chart" ? content.map(bar).filter((x) => x !== null) : [];
      if (items.length > 0) blocks.push({ type: "kpi", items });
      else if (bars.length > 0) blocks.push({ type: "chart", bars });
      else blocks.push({ type: "code", text: body.join("\n") });
      // Il server può aggiungere le fonti in coda alla riga che chiude il blocco: non vanno perse.
      const after = i < lines.length ? lines[i].replace(CLOSING_FENCE, "").trim() : "";
      if (after) blocks.push({ type: "paragraph", text: after });
      continue;
    }

    if (TABLE_ROW.test(raw) && i + 1 < lines.length && TABLE_SEPARATOR.test(lines[i + 1])) {
      const header = cells(raw);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && TABLE_ROW.test(lines[i]); i++) {
        const row = cells(lines[i]);
        // Celle in più (testo dopo l'ultima "|", o una barra di troppo) vanno in coda all'ultima colonna.
        if (row.length > header.length) row.splice(header.length - 1, Infinity, row.slice(header.length - 1).filter(Boolean).join(" "));
        rows.push(row);
      }
      i--;
      blocks.push({ type: "table", header, rows });
      continue;
    }

    const heading = /^#{1,6}\s+(.*)$/.exec(raw);
    if (heading) {
      blocks.push({ type: "heading", text: heading[1] });
      continue;
    }
    const bullet = /^(\s*)[-*•]\s+(.*)$/.exec(raw);
    if (bullet) {
      blocks.push({ type: "bullet", text: bullet[2], depth: Math.min(3, Math.floor(bullet[1].length / 2)) });
      continue;
    }
    blocks.push({ type: "paragraph", text: raw });
  }
  return blocks;
}

/**
 * Le risposte di /idea-validator iniziano con un capitolo di dashboard (statistiche e grafico, senza testo lungo):
 * è il testo fino al secondo titolo. Se la risposta non ha questa forma, la dashboard è vuota.
 */
export function splitDashboard(text: string): { dashboard: string; rest: string } {
  const headings = [...text.matchAll(/^#{1,6}\s+.*$/gm)];
  if (headings.length < 2 || headings[0].index !== text.search(/\S/)) return { dashboard: "", rest: text };
  const dashboard = text.slice(0, headings[1].index).trim();
  if (!/^\s*```\s*(kpi|chart)\s*$/im.test(dashboard)) return { dashboard: "", rest: text };
  return { dashboard, rest: text.slice(headings[1].index).trim() };
}
