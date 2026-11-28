import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BarChart3, Check, Copy, Loader2, Maximize2 } from "lucide-react";
import { Markdown } from "@/components/message-body";
import { Modal } from "@/components/modal";
import { useI18n } from "@/i18n/i18n-provider";
import { splitDashboard } from "@/lib/markdown-blocks";

type Command = "ask" | "idea-validator";

const CARD = "mt-2 max-w-[560px] rounded-[calc(14px*var(--radius-scale))] border border-app-ai-border bg-app-ai-bg px-3.5 py-3 text-[15px] leading-relaxed break-words text-app-text";

/**
 * La risposta di /ask: segnaposto con cerchio che gira mentre il modello pensa, poi il testo in markdown.
 * Per /idea-validator la card mostra solo la dashboard; l'analisi completa si apre in un popup, da cui si copia.
 */
export function AskCard({ status, body, command = "ask" }: { status: "pending" | "done" | "failed"; body: string; command?: Command }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  if (status === "pending") {
    return (
      <div role="status" className="mt-2 flex w-fit max-w-full items-center gap-2.5 rounded-[calc(14px*var(--radius-scale))] border border-app-ai-border bg-app-ai-bg px-3.5 py-2.5 text-sm text-app-ai">
        <Loader2 className="size-4 animate-spin" strokeWidth={2.2} />
        <span className="animate-pulse">{t("chat.asking")}</span>
      </div>
    );
  }
  if (status === "failed") return <div className="mt-2 text-sm text-app-text-dim italic">{t("chat.askFailed")}</div>;

  if (command !== "idea-validator") {
    return (
      <div className={CARD}>
        <Markdown text={body} />
      </div>
    );
  }

  const { dashboard } = splitDashboard(body);
  return (
    <div className={CARD}>
      {/* Senza una dashboard riconoscibile (risposta fuori formato) la card mostra tutto, come /ask. */}
      <Markdown text={dashboard || body} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-1.5 rounded-[calc(10px*var(--radius-scale))] bg-app-accent px-3 py-1.5 text-[13px] font-bold text-app-accent-fg hover:opacity-90"
        >
          <Maximize2 className="size-3.5" strokeWidth={2.4} />
          {t("chat.ideaOpenFull")}
        </button>
        <CopyButton text={body} label={t("chat.copyText")} />
      </div>
      {open &&
        createPortal(
          <Modal title={t("chat.ideaTitle")} onClose={() => setOpen(false)} wide>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={body} label={t("chat.copyText")} />
              {dashboard && <CopyButton text={statsText(dashboard)} label={t("chat.copyStats")} icon="stats" />}
            </div>
            <div className="text-[15px] leading-relaxed break-words">
              <Markdown text={body} />
            </div>
          </Modal>,
          document.body,
        )}
    </div>
  );
}

/** Le statistiche come testo semplice, una per riga ("Domanda: 7/10"), pronte da incollare altrove. */
function statsText(dashboard: string): string {
  return dashboard
    .split("\n")
    .filter((l) => !/^\s*```/.test(l))
    .map((l) => l.replace(/^#{1,6}\s+/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function CopyButton({ text, label, icon = "copy" }: { text: string; label: string; icon?: "copy" | "stats" }) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const id = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(id);
  }, [state]);

  const Icon = state === "copied" ? Check : icon === "stats" ? BarChart3 : Copy;
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => setState("copied"),
          () => setState("failed"),
        );
      }}
      className="flex items-center gap-1.5 rounded-[calc(10px*var(--radius-scale))] border border-app-border bg-app-field px-3 py-1.5 text-[13px] font-bold text-app-text hover:bg-app-raised"
    >
      <Icon className="size-3.5" strokeWidth={2.4} />
      <span aria-live="polite">{state === "copied" ? t("chat.copied") : state === "failed" ? t("chat.copyFailed") : label}</span>
    </button>
  );
}
