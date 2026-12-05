import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import type { ConversationItem } from "@/components/chat-app";
import { useI18n } from "@/i18n/i18n-provider";
import { areNotificationsEnabled, playNotificationSound } from "@/lib/notification-sound";
import { formatGeoResult } from "@/lib/geo";
import { formatWordleResult } from "@/lib/wordle";
import { isMuted } from "@/components/mute-menu";

const isWindows = typeof navigator !== "undefined" && /windows/i.test(navigator.userAgent);

/** Pallino rosso col numero (9+ oltre le nove), come PNG per l'icona sovrapposta di Windows. */
async function badgePng(count: number): Promise<Uint8Array> {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e5322d";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.fill();
  const label = count > 9 ? "9+" : String(count);
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold ${label.length > 1 ? 34 : 42}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, size / 2, size / 2 + 3);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("png"))), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Testo della notifica di un gioco, dal corpo del messaggio che lo mostra (il resto è sasso-carta-forbici). */
const GAME_NOTIFICATION: Partial<Record<string, "notif.quiz" | "notif.wordle" | "notif.geo" | "notif.coro">> = { quiz: "notif.quiz", wordle: "notif.wordle", geo: "notif.geo", coro: "notif.coro" };

type Latest = NonNullable<ConversationItem["latest"]>;

/** La finestra non è davanti all'utente? */
const inBackground = () => document.hidden || !document.hasFocus();

async function ensurePermission(): Promise<boolean> {
  try {
    if (await isPermissionGranted()) return true;
    return (await requestPermission()) === "granted";
  } catch {
    return false;
  }
}

/**
 * Notifiche di sistema per i messaggi nuovi (con suono), numero di non letti sull'icona nel Dock
 * e rimbalzo dell'icona. Le notifiche partono solo se l'app non è in primo piano e non sono spente nelle Impostazioni.
 */
export function useMessageNotifications(conversations: ConversationItem[] | null | undefined) {
  const { t, locale } = useI18n();
  const seen = useRef<Map<string, string> | null>(null); // chat → id dell'ultimo messaggio già visto

  // Chiede il permesso subito, così il sistema mostra la richiesta al primo avvio e non al primo messaggio.
  useEffect(() => {
    if (isTauri()) void ensurePermission();
  }, []);

  // Numero sull'icona: le chat silenziate non lo fanno salire.
  const totalUnread = conversations?.reduce((sum, c) => sum + (isMuted(c.mutedUntil) ? 0 : c.unreadCount), 0) ?? 0;
  useEffect(() => {
    if (!isTauri()) return;
    const win = getCurrentWindow();
    if (isWindows) {
      // Bollino senza numero anche sull'icona nell'area di notifica, visibile quando la finestra è nascosta.
      invoke("set_tray_unread", { unread: totalUnread > 0 }).catch(() => undefined);
      // Windows non ha il numero sull'icona: si disegna un pallino rosso da sovrapporre all'icona nella barra delle applicazioni.
      void (async () => {
        try {
          await win.setOverlayIcon(totalUnread > 0 ? await badgePng(totalUnread) : undefined);
        } catch {
          // non supportato
        }
      })();
    } else {
      win.setBadgeCount(totalUnread > 0 ? totalUnread : undefined).catch(() => undefined);
    }
  }, [totalUnread]);

  useEffect(() => {
    if (!conversations) return;
    const previous = seen.current;
    const next = new Map<string, string>(previous ?? []);
    const fresh: { title: string; latest: Latest }[] = [];

    for (const c of conversations) {
      if (!c.latest) continue;
      // Una chat silenziata non fa notifiche né suono (i non letti restano nella lista).
      if (previous && previous.get(c._id) !== c.latest.id && !isMuted(c.mutedUntil)) fresh.push({ title: c.title, latest: c.latest });
      next.set(c._id, c.latest.id);
    }
    seen.current = next;
    // La prima volta si memorizza solo ciò che c'è già: niente raffica di notifiche all'avvio.
    if (!previous || fresh.length === 0 || !isTauri() || !inBackground() || !areNotificationsEnabled()) return;

    const preview = (l: Latest): string => {
      const caption = l.body.trim();
      if (l.kind === "gif") return "GIF";
      if (l.kind === "game") return t(GAME_NOTIFICATION[l.body] ?? "notif.game");
      if (l.kind === "media") {
        const label = t(l.attachment === "video" ? "notif.video" : l.attachment === "file" ? "notif.file" : "notif.photo");
        return caption ? `${label} ${caption}` : label;
      }
      if (l.style === "random") return t("notif.random");
      if (l.style === "flip") return t("notif.flip");
      if (l.style === "spoiler") return t("notif.spoiler");
      return caption;
    };

    void (async () => {
      if (!(await ensurePermission())) return;
      for (const { title, latest } of fresh.slice(-3)) {
        // La chiusura di un Wordle Duel non ha autore ma non è una risposta dell'AI: titolo della chat e riga del risultato.
        if (latest.wordleResult) {
          sendNotification({ title, body: formatWordleResult(latest.wordleResult, t) });
          continue;
        }
        if (latest.geoResult) {
          sendNotification({ title, body: formatGeoResult(latest.geoResult, t, locale) });
          continue;
        }
        const author = latest.authorName ?? t("chat.aiName");
        const text = preview(latest);
        // In un gruppo si legge chi scrive; in una chat diretta il titolo è già il suo nome.
        const isGroup = author !== title;
        sendNotification({ title: isGroup ? title : author, body: isGroup ? `${author}: ${text}` : text });
      }
      playNotificationSound(); // un solo suono per tutte le notifiche del gruppo
      void getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => undefined);
    })();
  }, [conversations, t, locale]);
}
