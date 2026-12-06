// Regole delle emoji personalizzate, condivise tra server e client (nessuna dipendenza: si importa da entrambi).

/** Formati accettati: immagini ferme o animate (GIF, WebP animato). */
export const EMOJI_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const EMOJI_ACCEPT = EMOJI_TYPES.join(",");
export const MAX_EMOJI_BYTES = 2 * 1024 * 1024;
/** Quante emoji può avere il set di una persona. */
export const MAX_EMOJI_PER_PROFILE = 200;
/** Quante emoji personalizzate diverse può contenere un messaggio. */
export const MAX_EMOJI_PER_MESSAGE = 50;

/** Prefisso delle reazioni con un'emoji personalizzata: `custom:<id>`. */
export const CUSTOM_REACTION_PREFIX = "custom:";

/** Il nome è il comando: si scrive `:nome:` nel messaggio. Da 2 a 32 lettere minuscole, cifre o `_`. */
const NAME = /^[a-z0-9_]{2,32}$/;
const TOKEN = /:([A-Za-z0-9_]{2,32}):/g;

/** Il nome ripulito (minuscolo, senza i due punti attorno), o null se non è valido. */
export function normalizeEmojiName(raw: string): string | null {
  const name = raw.trim().replace(/^:+|:+$/g, "").toLowerCase();
  return NAME.test(name) ? name : null;
}

/** Un nome valido da proporre a partire dal nome di un file ("Party Parrot.gif" → "party_parrot"). */
export function suggestEmojiName(fileName: string): string {
  const base = fileName
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return base.length >= 2 ? base : "emoji";
}

/** I nomi (minuscoli, senza ripetizioni) dei comandi `:nome:` presenti in un testo. */
export function emojiNamesIn(text: string): string[] {
  const names = new Set<string>();
  for (const m of text.matchAll(TOKEN)) names.add(m[1].toLowerCase());
  return [...names];
}

export type EmojiPart = { type: "text"; text: string } | { type: "emoji"; name: string; raw: string };

/** Divide un testo in parti di testo e comandi `:nome:`; diventano emoji solo i nomi in `known`. */
export function splitEmoji(text: string, known: (name: string) => boolean): EmojiPart[] {
  const parts: EmojiPart[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const name = m[1].toLowerCase();
    if (!known(name)) continue;
    if (m.index > last) parts.push({ type: "text", text: text.slice(last, m.index) });
    parts.push({ type: "emoji", name, raw: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ type: "text", text: text.slice(last) });
  return parts;
}
