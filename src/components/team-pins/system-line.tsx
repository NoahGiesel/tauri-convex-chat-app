import { useI18n } from "@/i18n/i18n-provider";

type PinSystem = { action: "pinned" | "unpinned"; name: string; teamName: string };
type GoalSystem = { action: "goal" };

/** La riga di sistema al centro della chat, "📌 Stefan ha pinnato Inter", nello stile della riga del Wordle Duel. */
export function SystemLine({ system }: { system: PinSystem | GoalSystem }) {
  const { t } = useI18n();
  // Le vecchie righe "⚽ Gol!" rimaste nei messaggi di 0.1.49 non si mostrano più: il gol ora è un toast.
  if (system.action === "goal") return null;
  return (
    <div className="my-2 flex justify-center">
      <span data-testid="system-line" className="rounded-full border border-app-border bg-app-field/60 px-3 py-1 text-xs font-semibold text-app-text-muted">
        {t(system.action === "pinned" ? "teamPins.pinned" : "teamPins.unpinned", { name: system.name, team: system.teamName })}
      </span>
    </div>
  );
}
