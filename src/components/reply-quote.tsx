import type { ReactNode } from "react";
import { Reply, X } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { MessageKey } from "@/i18n/en";
import { useI18n } from "@/i18n/i18n-provider";
import { cn } from "@/lib/utils";

type ListedMessage = FunctionReturnType<typeof api.messages.list>["page"][number];

/** Quello che serve per mostrare il messaggio citato (come lo manda `messages.list`): nel campo di scrittura e sopra la risposta. */
export type ReplyRef = NonNullable<ListedMessage["replyTo"]>;

/** Il riferimento per rispondere a un messaggio della lista. */
export function replyRefOf(m: ListedMessage): ReplyRef {
  return {
    id: m._id,
    deleted: false,
    authorName: m.kind === "ai" ? null : m.authorName,
    kind: m.kind,
    style: m.style,
    body: m.body.slice(0, 140),
    attachment: m.attachments[0]?.type ?? null,
  };
}

const ATTACHMENT_LABEL: Record<NonNullable<ReplyRef["attachment"]>, MessageKey> = {
  image: "notif.photo",
  video: "notif.video",
  file: "notif.file",
};

/** Una riga che riassume il messaggio citato. */
export function replyPreview(r: ReplyRef, t: (key: MessageKey) => string): string {
  if (r.deleted) return t("reply.deleted");
  if (r.kind === "gif") return "GIF";
  if (r.kind === "game") return t("notif.game");
  if (r.kind === "media") {
    const label = t(ATTACHMENT_LABEL[r.attachment ?? "image"]);
    return r.body ? `${label} ${r.body}` : label;
  }
  if (r.style === "spoiler") return t("notif.spoiler");
  if (r.style === "random") return `🎲 ${r.body.split("|")[0]}`;
  if (r.style === "flip") return t("notif.flip");
  return r.body.replace(/\s+/g, " ");
}

/** Sopra una risposta: chi ha scritto il messaggio citato e il suo inizio; un clic porta al messaggio. */
function ReplyQuote({ reply, onJump }: { reply: ReplyRef; onJump: (id: Id<"messages">) => void }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      disabled={reply.deleted}
      title={reply.deleted ? undefined : t("reply.jump")}
      onClick={() => onJump(reply.id)}
      className="flex w-full min-w-0 items-center gap-1.5 rounded-lg border-l-[3px] border-app-accent bg-app-bg/70 py-1.5 pr-2.5 pl-2 text-left text-[13px] enabled:hover:bg-app-bg disabled:cursor-default"
    >
      <Reply className="size-3.5 shrink-0 text-app-text-dim" strokeWidth={2.2} />
      {!reply.deleted && <strong className="shrink-0 text-app-accent-text">{reply.authorName ?? t("chat.aiName")}</strong>}
      <span className={cn("min-w-0 truncate text-app-text-muted", reply.deleted && "italic")}>{replyPreview(reply, t)}</span>
    </button>
  );
}

/**
 * Una risposta è un unico blocco: in cima il messaggio citato, sotto il testo della risposta.
 * Senza `reply` mostra solo il contenuto, così i messaggi normali restano come sono.
 */
export function ReplyBlock({ reply, onJump, children }: { reply: ReplyRef | null; onJump: (id: Id<"messages">) => void; children: ReactNode }) {
  if (!reply) return <>{children}</>;
  return (
    <div className="mt-1 flex w-fit max-w-[min(560px,100%)] min-w-[min(240px,100%)] flex-col gap-1 rounded-[calc(14px*var(--radius-scale))] border border-app-border bg-app-field/50 p-1.5">
      <ReplyQuote reply={reply} onJump={onJump} />
      <div className="min-w-0 px-1.5 pb-0.5">{children}</div>
    </div>
  );
}

/** Nel campo di scrittura: a quale messaggio stai rispondendo, con la X per annullare. */
export function ReplyComposerBar({ reply, onCancel }: { reply: ReplyRef; onCancel: () => void }) {
  const { t } = useI18n();
  return (
    <div className="px-1.5 pt-1.5">
    <div className="flex items-center gap-2.5 rounded-xl border-l-[3px] border-app-accent bg-app-field/70 py-1.5 pr-1.5 pl-2.5 text-[13px]">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-app-accent-soft text-app-accent-text">
        <Reply className="size-4" strokeWidth={2.2} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-bold text-app-accent-text">{t("reply.to", { name: reply.authorName ?? t("chat.aiName") })}</div>
        <div className="truncate text-app-text-muted">{replyPreview(reply, t)}</div>
      </div>
      <button
        type="button"
        aria-label={t("reply.cancel")}
        title={t("reply.cancel")}
        onClick={onCancel}
        className="flex size-7 shrink-0 items-center justify-center rounded-lg text-app-text-muted hover:bg-app-field hover:text-app-text"
      >
        <X className="size-4" />
      </button>
    </div>
    </div>
  );
}
