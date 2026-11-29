import { useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { getRunPlacePref, setRunPlacePref, type RunPlace } from "@/lib/wordle-dock";

/** Dove si apre la Run di Wordle Duel: nella sidebar della chat o in una finestra esterna. */
export function SettingsWordlePlace() {
  const { t } = useI18n();
  const [value, setValue] = useState<RunPlace>(() => getRunPlacePref() ?? "sidebar");

  return (
    <section className="flex items-center gap-4 rounded-[calc(18px*var(--radius-scale))] border border-app-border bg-app-panel px-6 py-5">
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-bold text-app-text-strong">{t("settings.wordlePlace.title")}</div>
        <div className="mt-0.5 text-[13px] text-app-text-muted">{t("settings.wordlePlace.description")}</div>
      </div>
      <select
        aria-label={t("settings.wordlePlace.title")}
        value={value}
        onChange={(e) => {
          const place = e.target.value as RunPlace;
          setValue(place);
          setRunPlacePref(place);
        }}
        className="h-10 w-44 rounded-xl border border-app-border-strong bg-app-field px-3 text-sm font-semibold text-app-text outline-none transition-colors focus:border-app-accent-bright"
      >
        <option value="sidebar">{t("settings.wordlePlace.sidebar")}</option>
        <option value="window">{t("settings.wordlePlace.window")}</option>
      </select>
    </section>
  );
}
