import { splitLinks } from "../../convex/linkRules";

/**
 * Toglie dal testo i link in testa e in coda che hanno già la loro card sotto il messaggio,
 * così link e anteprima non sembrano due cose distinte. Un link in mezzo alla frase resta, sennò la frase si rompe.
 */
export function stripPreviewedLinks(body: string, previewed: ReadonlySet<string>): string {
  const parts = splitLinks(body);
  const removable = (i: number) => {
    const p = parts[i];
    return p.type === "link" ? previewed.has(p.href) : p.text.trim() === "";
  };
  let start = 0;
  let end = parts.length;
  while (start < end && removable(start)) start++;
  while (end > start && removable(end - 1)) end--;
  if (start === 0 && end === parts.length) return body;
  return parts
    .slice(start, end)
    .map((p) => p.text)
    .join("")
    .trim();
}
