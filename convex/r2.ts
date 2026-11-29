import { AwsClient } from "aws4fetch";
import { fail } from "./model";

/** Client S3 per Cloudflare R2. Le chiavi stanno nelle variabili d'ambiente di Convex, mai nel client. */
export function r2() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_JURISDICTION, R2_ENDPOINT } = process.env;
  // Bucket creati con giurisdizione "eu" (o "fedramp") hanno un indirizzo diverso.
  const host = R2_JURISDICTION ? `${R2_ACCOUNT_ID}.${R2_JURISDICTION.trim()}.r2.cloudflarestorage.com` : `${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) throw fail("media_not_configured");
  return {
    client: new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" }),
    // R2_ENDPOINT esiste solo per i test E2E, che puntano a uno stub locale; in produzione non è impostato.
    endpoint: `${R2_ENDPOINT?.trim() || `https://${host}`}/${R2_BUCKET}`,
  };
}

const HOUR = 60 * 60 * 1000;

/**
 * Link di lettura firmato per un file del bucket privato.
 * La firma parte dall'inizio dell'ora corrente e dura 24 ore: dentro la stessa ora il link non cambia
 * (la lista messaggi non si aggiorna a vuoto e il browser tiene le immagini in cache) e resta valido per almeno 23 ore.
 */
export async function signedReadUrl(key: string, download?: { name: string; inline: boolean }): Promise<string> {
  const { client, endpoint } = r2();
  const datetime = new Date(Math.floor(Date.now() / HOUR) * HOUR)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const url = new URL(`${endpoint}/${key}`);
  url.searchParams.set("X-Amz-Expires", "86400");
  // I documenti si scaricano col loro nome vero, non con quello casuale della chiave.
  if (download) {
    const ascii = download.name.replace(/[^\x20-\x7e]|["\\]/g, "_");
    url.searchParams.set(
      "response-content-disposition",
      `${download.inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(download.name)}`,
    );
  }
  const signed = await client.sign(new Request(url, { method: "GET" }), { aws: { signQuery: true, datetime } });
  return signed.url;
}
