// Regole condivise tra server e client per gli allegati (nessuna dipendenza: si importa da entrambi).

export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
export const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};
/** Documenti da scaricare: si mostrano come scheda con nome e dimensione, senza anteprima. */
export const FILE_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "application/zip": "zip",
  "text/plain": "txt",
  "text/csv": "csv",
  "text/markdown": "md",
  "application/json": "json",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/** Valore per l'attributo `accept` del selettore file (tipi ed estensioni: alcuni sistemi non danno il tipo dei documenti). */
export const MEDIA_ACCEPT = [
  ...Object.keys(IMAGE_TYPES),
  ...Object.keys(VIDEO_TYPES),
  ...Object.keys(FILE_TYPES),
  ...Object.values(FILE_TYPES).map((ext) => `.${ext}`),
].join(",");

/** Nomi diversi con cui i sistemi operativi chiamano gli stessi formati. */
const MIME_ALIASES: Record<string, string> = {
  "application/x-zip-compressed": "application/zip",
  "application/x-zip": "application/zip",
  "text/x-markdown": "text/markdown",
  "application/vnd.ms-excel.csv": "text/csv",
};
const MIME_BY_EXT: Record<string, string> = Object.fromEntries(
  Object.entries({ ...IMAGE_TYPES, ...VIDEO_TYPES, ...FILE_TYPES }).map(([mime, ext]) => [ext, mime]),
);
MIME_BY_EXT.jpeg = "image/jpeg";

/**
 * Il tipo con cui caricare un file scelto dall'utente: quello del sistema se lo conosciamo,
 * altrimenti quello dell'estensione (su Windows un .md o un .csv spesso arriva senza tipo o con un alias).
 */
export function normalizeMime(mime: string, name: string): string {
  const known = MIME_ALIASES[mime] ?? mime;
  if (IMAGE_TYPES[known] || VIDEO_TYPES[known] || FILE_TYPES[known]) return known;
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase();
  return (ext && MIME_BY_EXT[ext]) || mime;
}

export type AttachmentType = "image" | "video" | "file";

export type MediaCheck =
  | { ok: true; type: AttachmentType; ext: string }
  | { ok: false; reason: "media_type" | "media_too_large" };

export function classifyMedia(mime: string, size: number): MediaCheck {
  const image = IMAGE_TYPES[mime];
  const video = VIDEO_TYPES[mime];
  const file = FILE_TYPES[mime];
  if (!image && !video && !file) return { ok: false, reason: "media_type" };
  if (!Number.isFinite(size) || size <= 0) return { ok: false, reason: "media_type" };
  const max = image ? MAX_IMAGE_BYTES : video ? MAX_VIDEO_BYTES : MAX_FILE_BYTES;
  if (size > max) return { ok: false, reason: "media_too_large" };
  if (image) return { ok: true, type: "image", ext: image };
  if (video) return { ok: true, type: "video", ext: video };
  return { ok: true, type: "file", ext: file };
}
