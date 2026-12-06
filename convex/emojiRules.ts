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

/**
 * Come si mostra un'emoji: il ritaglio, gli angoli e la dimensione nei messaggi.
 * Il file resta quello caricato (le GIF restano animate): l'aspetto si applica quando la si disegna.
 */
export interface EmojiLook {
  /** La parte dell'immagine che si vede, in frazioni della larghezza e dell'altezza (0–1). */
  crop: { x: number; y: number; w: number; h: number };
  /** Larghezza diviso altezza del ritaglio, in pixel dell'immagine. */
  aspect: number;
  /** Raggio degli angoli, in frazione del lato più corto: 0 = squadrati, 0,5 = cerchio (o pillola). */
  radius: number;
  /** Dimensione nei messaggi rispetto a quella normale: 1 = 100%. */
  scale: number;
}

export const MIN_EMOJI_SCALE = 0.5;
export const MAX_EMOJI_SCALE = 2;
export const MAX_EMOJI_RADIUS = 0.5;
/** Il lato più piccolo che può avere un ritaglio, in frazione dell'immagine. */
export const MIN_EMOJI_CROP = 0.02;
const MAX_ASPECT = 20;

/** L'aspetto di partenza: tutta l'immagine, angoli squadrati, dimensione normale. */
export function defaultLook(aspect: number): EmojiLook {
  return { crop: { x: 0, y: 0, w: 1, h: 1 }, aspect, radius: 0, scale: 1 };
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** L'aspetto riportato nei limiti (ritaglio dentro l'immagine, angoli e dimensione nell'intervallo), o null se non è valido. */
export function cleanLook(look: EmojiLook): EmojiLook | null {
  const numbers = [look.crop.x, look.crop.y, look.crop.w, look.crop.h, look.aspect, look.radius, look.scale];
  if (!numbers.every(Number.isFinite) || look.aspect <= 0) return null;
  const w = clamp(look.crop.w, MIN_EMOJI_CROP, 1);
  const h = clamp(look.crop.h, MIN_EMOJI_CROP, 1);
  return {
    crop: { x: clamp(look.crop.x, 0, 1 - w), y: clamp(look.crop.y, 0, 1 - h), w, h },
    aspect: clamp(look.aspect, 1 / MAX_ASPECT, MAX_ASPECT),
    radius: clamp(look.radius, 0, MAX_EMOJI_RADIUS),
    scale: clamp(look.scale, MIN_EMOJI_SCALE, MAX_EMOJI_SCALE),
  };
}

/** Il riquadro più grande con le proporzioni `aspect` che sta in `maxW` × `maxH` (nella stessa unità). */
export function fitBox(aspect: number, maxW: number, maxH: number): { w: number; h: number } {
  return aspect >= maxW / maxH ? { w: maxW, h: maxW / aspect } : { w: maxH * aspect, h: maxH };
}

/**
 * Dove mettere l'immagine intera dentro un riquadro che mostra solo il ritaglio:
 * dimensione e spostamento in percentuali del riquadro.
 */
export function cropPlacement(crop: EmojiLook["crop"]): { width: number; height: number; left: number; top: number } {
  return { width: 100 / crop.w, height: 100 / crop.h, left: (-crop.x / crop.w) * 100, top: (-crop.y / crop.h) * 100 };
}

// Modifiche al ritaglio fatte nell'editor. `imageAspect` è larghezza/altezza dell'immagine intera: serve perché
// un ritaglio "quadrato" lo sia in pixel e non in frazioni. Gli spostamenti sono in frazioni dell'immagine.

export type CropCorner = "nw" | "ne" | "sw" | "se";
type Crop = EmojiLook["crop"];

/** Le proporzioni in pixel di un ritaglio. */
export function cropAspect(crop: Crop, imageAspect: number): number {
  return (crop.w * imageAspect) / crop.h;
}

/** L'aspetto con un altro ritaglio (e le proporzioni che ne seguono). */
export function withCrop(look: EmojiLook, crop: Crop, imageAspect: number): EmojiLook {
  return { ...look, crop, aspect: cropAspect(crop, imageAspect) };
}

/** Il ritaglio spostato, senza uscire dall'immagine. */
export function moveCrop(crop: Crop, dx: number, dy: number): Crop {
  return { ...crop, x: clamp(crop.x + dx, 0, 1 - crop.w), y: clamp(crop.y + dy, 0, 1 - crop.h) };
}

/**
 * Il ritaglio dopo aver trascinato un angolo: l'angolo opposto resta fermo, il riquadro resta dentro l'immagine
 * e non scende sotto `min` (in frazione del lato). Con `square` resta quadrato in pixel.
 */
export function resizeCrop(crop: Crop, corner: CropCorner, dx: number, dy: number, imageAspect: number, square: boolean, min = MIN_EMOJI_CROP): Crop {
  // Si lavora in uno spazio largo `a` e alto 1, dove le distanze sono proporzionali ai pixel.
  const a = imageAspect;
  const west = corner === "nw" || corner === "sw";
  const north = corner === "nw" || corner === "ne";
  const left = crop.x * a;
  const right = (crop.x + crop.w) * a;
  const top = crop.y;
  const bottom = crop.y + crop.h;
  const anchorX = west ? right : left;
  const anchorY = north ? bottom : top;
  const cornerX = clamp((west ? left : right) + dx * a, 0, a);
  const cornerY = clamp((north ? top : bottom) + dy, 0, 1);
  const roomX = west ? anchorX : a - anchorX;
  const roomY = north ? anchorY : 1 - anchorY;
  let w = west ? anchorX - cornerX : cornerX - anchorX;
  let h = north ? anchorY - cornerY : cornerY - anchorY;
  if (square) {
    w = h = clamp(Math.max(w, h), Math.max(min * a, min), Math.min(roomX, roomY));
  } else {
    w = clamp(w, min * a, roomX);
    h = clamp(h, min, roomY);
  }
  return { x: (west ? anchorX - w : anchorX) / a, y: north ? anchorY - h : anchorY, w: w / a, h };
}

/** Il quadrato (in pixel) più grande al centro del ritaglio. */
export function squareCrop(crop: Crop, imageAspect: number): Crop {
  const a = imageAspect;
  const side = Math.min(crop.w * a, crop.h);
  return { x: crop.x + (crop.w - side / a) / 2, y: crop.y + (crop.h - side) / 2, w: side / a, h: side };
}
