import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation } from "convex/react";
import { Bell, BellOff } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { MessageKey } from "@/i18n/en";
import { useI18n } from "@/i18n/i18n-provider";
import { errorKey } from "@/lib/errors";
import { cn } from "@/lib/utils";

/** Stesso valore di `MUTED_FOREVER` in convex/conversations.ts. */
const MUTED_FOREVER = Number.MAX_SAFE_INTEGER;

/** La chat è silenziata adesso? */
export function isMuted(mutedUntil: number | null, now = Date.now()): boolean {
  return mutedUntil !== null && mutedUntil > now;
}

const DURATIONS = [
  ["1h", "mute.1h"],
  ["8h", "mute.8h"],
  ["24h", "mute.24h"],
  ["1w", "mute.1w"],
  ["forever", "mute.forever"],
] as const satisfies readonly (readonly [string, MessageKey])[];

/** "Silenziata fino a mar 14:30" o "Silenziata", per il tooltip della campanella. */
export function useMuteLabel() {
  const { t, locale } = useI18n();
  return (mutedUntil: number) =>
    mutedUntil >= MUTED_FOREVER
      ? t("mute.forever.label")
      : t("mute.until", {
          time: new Date(mutedUntil).toLocaleString(locale, { weekday: "short", hour: "2-digit", minute: "2-digit" }),
        });
}

/** La campanella sulla riga di una chat: apre il menu per silenziarla o riattivarla. */
export function MuteButton({
  conversationId,
  mutedUntil,
  className,
  onError,
}: {
  conversationId: Id<"conversations">;
  mutedUntil: number | null;
  className?: string;
  onError?: (text: string) => void;
}) {
  const { t } = useI18n();
  const setMute = useMutation(api.conversations.setMute);
  const muteLabel = useMuteLabel();
  const [at, setAt] = useState<{ top: number; left: number; up: boolean } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const muted = isMuted(mutedUntil);

  useEffect(() => {
    if (!at) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setAt(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAt(null);
    };
    const close = () => setAt(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, [at]);

  const choose = (duration: (typeof DURATIONS)[number][0] | "off") => {
    setAt(null);
    void setMute({ conversationId, duration }).catch((e) => onError?.(t(errorKey(e))));
  };

  const label = muted ? muteLabel(mutedUntil!) : t("mute.title");
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={at !== null}
        onClick={(e) => {
          e.stopPropagation();
          if (at) return setAt(null);
          const r = e.currentTarget.getBoundingClientRect();
          // Nella metà bassa della finestra il menu si apre verso l'alto.
          const up = r.top > window.innerHeight / 2;
          setAt({ top: up ? r.top - 4 : r.bottom + 4, left: r.left, up });
        }}
        className={className}
      >
        {muted ? <BellOff className="size-3.5" strokeWidth={2} /> : <Bell className="size-3.5" strokeWidth={2} />}
      </button>
      {at &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: at.top, left: at.left }}
            className={cn(
              "fixed z-50 flex w-56 flex-col gap-px rounded-xl border border-app-border-strong bg-app-panel p-1 shadow-xl",
              at.up && "-translate-y-full",
            )}
          >
            <div className="px-2.5 pt-1.5 pb-1 text-xs font-bold text-app-text-muted">{muted ? label : t("mute.title")}</div>
            {DURATIONS.map(([duration, key]) => (
              <button
                key={duration}
                type="button"
                role="menuitem"
                onClick={() => choose(duration)}
                className="rounded-lg px-2.5 py-1.5 text-left text-sm font-semibold text-app-text hover:bg-app-field"
              >
                {t(key)}
              </button>
            ))}
            {muted && (
              <button
                type="button"
                role="menuitem"
                onClick={() => choose("off")}
                className="mt-1 flex items-center gap-2 rounded-lg border-t border-app-border px-2.5 py-1.5 text-left text-sm font-bold text-app-accent-text hover:bg-app-field"
              >
                <Bell className="size-3.5" strokeWidth={2.2} />
                {t("mute.off")}
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
