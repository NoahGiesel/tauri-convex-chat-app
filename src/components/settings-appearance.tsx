import { useRef, useState } from "react";
import { ChevronRight, Monitor, Moon, Pencil, Sun } from "lucide-react";
import { useSidebar, type SidebarSide } from "@/hooks/use-sidebar";
import { useI18n } from "@/i18n/i18n-provider";
import {
  APP_FONTS,
  FONT_SIZES,
  LETTER_SPACING_MAX,
  LETTER_SPACING_MIN,
  LETTER_SPACING_STEP,
  setTypography,
  useTypography,
} from "@/lib/app-font";
import { mix } from "@/themes/build-theme";
import { useTheme, type ThemeMode } from "@/themes/theme-provider";
import { cn } from "@/lib/utils";
import { outlineButtonClass, sectionLabelClass } from "@/lib/ui-classes";

const RADIUS_STEPS = [
  { value: 0, label: "settings.appearance.radiusNone" },
  { value: 0.5, label: "settings.appearance.radiusLow" },
  { value: 1, label: "settings.appearance.radiusNormal" },
  { value: 1.5, label: "settings.appearance.radiusHigh" },
] as const;

/** Impostazioni › Aspetto: temi pronti, accento personalizzato e configurazione JSON importabile/esportabile. */
export function SettingsAppearance() {
  const { t } = useI18n();
  const { theme, themes, definition, preference, mode, setMode, setTheme, setCustomAccent, setRadius, exportTheme, importTheme } = useTheme();
  const { side, setSide } = useSidebar();
  const typography = useTypography();
  const visibleThemes = mode === "system" ? themes : themes.filter((p) => p.mode === mode);
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const rows: { label: string; hex: string; editable?: boolean }[] = [
    { label: t("settings.appearance.accent"), hex: theme.accent, editable: true },
    { label: t("settings.appearance.background"), hex: theme.bg },
    { label: t("settings.appearance.sidebar"), hex: theme.sidebar },
    { label: t("settings.appearance.panel"), hex: theme.panel },
    { label: t("settings.appearance.text"), hex: theme.text },
    { label: t("settings.appearance.textMuted"), hex: theme.textMuted },
  ];

  const json = exportTheme();

  async function onImportFile(file: File | undefined) {
    if (!file) return;
    const result = importTheme(await file.text());
    if (result === null) setMessage(null);
    else
      setMessage({
        kind: "error",
        text: t(result === "invalid_json" ? "settings.appearance.importInvalidJson" : "settings.appearance.importInvalidFormat"),
      });
  }

  async function onExport() {
    try {
      await navigator.clipboard.writeText(json);
      setMessage({ kind: "ok", text: t("settings.appearance.exported") });
    } catch {
      setMessage(null); // il JSON resta visibile qui sotto e si può copiare a mano
    }
  }

  return (
    <div className="flex max-w-[820px] flex-col gap-[26px]">
      <div>
        <h1 className="text-[32px] font-extrabold tracking-tight text-app-text-strong">{t("settings.nav.appearance")}</h1>
        <p className="mt-2 text-[15px] text-app-text-muted">{t("settings.appearance.subtitle")}</p>
      </div>

      <section className="flex items-center gap-4 rounded-[calc(18px*var(--radius-scale))] border border-app-border bg-app-panel px-6 py-5">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold text-app-text-strong">{t("settings.appearance.sidebarPosition")}</div>
          <div className="mt-0.5 text-[13px] text-app-text-muted">{t("settings.appearance.sidebarPositionDescription")}</div>
        </div>
        <div role="group" aria-label={t("settings.appearance.sidebarPosition")} className="flex gap-0.5 rounded-[calc(11px*var(--radius-scale))] bg-app-field p-[3px]">
          {(["left", "right"] as SidebarSide[]).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={side === value}
              onClick={() => setSide(value)}
              className={cn(
                "h-8 rounded-lg px-4 text-sm font-semibold",
                side === value ? "bg-app-accent-soft text-app-text-strong" : "text-app-text-muted hover:text-app-text",
              )}
            >
              {t(value === "left" ? "settings.appearance.left" : "settings.appearance.right")}
            </button>
          ))}
        </div>
      </section>

      <section className="flex items-center gap-4 rounded-[calc(18px*var(--radius-scale))] border border-app-border bg-app-panel px-6 py-5">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold text-app-text-strong">{t("settings.appearance.radius")}</div>
          <div className="mt-0.5 text-[13px] text-app-text-muted">{t("settings.appearance.radiusDescription")}</div>
        </div>
        <div role="group" aria-label={t("settings.appearance.radius")} className="flex gap-0.5 rounded-[calc(11px*var(--radius-scale))] bg-app-field p-[3px]">
          {RADIUS_STEPS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={preference.radius === value}
              onClick={() => setRadius(value)}
              className={cn(
                "h-8 rounded-lg px-3.5 text-sm font-semibold",
                preference.radius === value ? "bg-app-accent-soft text-app-text-strong" : "text-app-text-muted hover:text-app-text",
              )}
            >
              {t(label)}
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-[calc(18px*var(--radius-scale))] border border-app-border bg-app-panel px-6 py-5">
        <div>
          <div className="text-[15px] font-bold text-app-text-strong">{t("settings.appearance.font")}</div>
          <div className="mt-0.5 text-[13px] text-app-text-muted">{t("settings.appearance.fontDescription")}</div>
        </div>
        <div role="group" aria-label={t("settings.appearance.font")} className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2.5">
          {APP_FONTS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={typography.font === f.id}
              onClick={() => setTypography({ font: f.id })}
              style={{ fontFamily: f.family }}
              className={cn(
                "flex flex-col items-start gap-1 rounded-[calc(12px*var(--radius-scale))] border-2 bg-app-field px-3.5 py-2.5 text-left",
                typography.font === f.id ? "border-app-accent" : "border-transparent hover:border-app-border-strong",
              )}
            >
              <span className="text-[26px] leading-none font-semibold text-app-text-strong">Aa</span>
              <span className="truncate text-[14px] font-medium text-app-text">{f.name}</span>
            </button>
          ))}
        </div>
        <details className="group rounded-[calc(12px*var(--radius-scale))] bg-app-field">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3.5 py-2.5 text-[13px] font-semibold text-app-text-muted select-none hover:text-app-text [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
            {t("settings.appearance.fontPreview")}
          </summary>
          <div className="flex flex-col gap-2 px-4 pt-1 pb-4">
            <div className="text-[22px] font-extrabold text-app-text-strong">Lorem ipsum dolor sit amet</div>
            <p className="text-[15px] leading-relaxed text-app-text">
              Consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim
              veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.
            </p>
            <p className="text-[13px] text-app-text-muted">
              <span className="font-bold">Duis aute irure</span> dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat
              nulla pariatur. 0123456789 · àèéìòù · ?!&amp;@
            </p>
          </div>
        </details>
      </section>

      <section className="flex items-center gap-4 rounded-[calc(18px*var(--radius-scale))] border border-app-border bg-app-panel px-6 py-5">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold text-app-text-strong">{t("settings.appearance.fontSize")}</div>
          <div className="mt-0.5 text-[13px] text-app-text-muted">{t("settings.appearance.fontSizeDescription")}</div>
        </div>
        <div role="group" aria-label={t("settings.appearance.fontSize")} className="flex gap-0.5 rounded-[calc(11px*var(--radius-scale))] bg-app-field p-[3px]">
          {FONT_SIZES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={typography.size === id}
              onClick={() => setTypography({ size: id })}
              className={cn(
                "h-8 rounded-lg px-3 text-sm font-semibold",
                typography.size === id ? "bg-app-accent-soft text-app-text-strong" : "text-app-text-muted hover:text-app-text",
              )}
            >
              {t(label)}
            </button>
          ))}
        </div>
      </section>

      <section className="flex items-center gap-4 rounded-[calc(18px*var(--radius-scale))] border border-app-border bg-app-panel px-6 py-5">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold text-app-text-strong">{t("settings.appearance.letterSpacing")}</div>
          <div className="mt-0.5 text-[13px] text-app-text-muted">{t("settings.appearance.letterSpacingDescription")}</div>
        </div>
        <input
          type="range"
          aria-label={t("settings.appearance.letterSpacing")}
          min={LETTER_SPACING_MIN}
          max={LETTER_SPACING_MAX}
          step={LETTER_SPACING_STEP}
          value={typography.letterSpacing}
          onChange={(e) => setTypography({ letterSpacing: Number(e.target.value) })}
          className="w-40 accent-app-accent"
        />
        <code className="w-[64px] rounded-lg bg-app-field px-2.5 py-1 text-center font-mono text-[13px] text-app-text-soft">
          {typography.letterSpacing > 0 ? "+" : ""}
          {typography.letterSpacing}px
        </code>
        {typography.letterSpacing !== 0 ? (
          <button
            type="button"
            onClick={() => setTypography({ letterSpacing: 0 })}
            className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-app-accent-text hover:bg-app-field"
          >
            {t("settings.appearance.reset")}
          </button>
        ) : (
          <span className="w-[66px]" />
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={sectionLabelClass}>{t("settings.appearance.themes")}</h2>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label={t("settings.appearance.mode")} className="flex gap-0.5 rounded-[calc(11px*var(--radius-scale))] bg-app-field p-[3px]">
            {(["dark", "light", "system"] as ThemeMode[]).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className={cn(
                  "flex h-8 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold",
                  mode === value ? "bg-app-accent-soft text-app-text-strong" : "text-app-text-muted hover:text-app-text",
                )}
              >
                {value === "dark" ? <Moon className="size-4" /> : value === "light" ? <Sun className="size-4" /> : <Monitor className="size-4" />}
                {t(value === "dark" ? "settings.appearance.modeDark" : value === "light" ? "settings.appearance.modeLight" : "settings.appearance.modeSystem")}
              </button>
            ))}
          </div>
          {mode === "system" && <p className="text-[13px] text-app-text-muted">{t("settings.appearance.systemHint")}</p>}
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3.5">
          {visibleThemes.map((p) => {
            const c = p.colors;
            // Un solo tema è "in uso": quello che si vede adesso. Con "Sistema" l'altro (chiaro o scuro) è solo in attesa.
            const inUse = p.id === definition.id;
            const selected = inUse && !preference.customAccent;
            const standby =
              preference.followSystem && !inUse && (p.id === preference.darkThemeId || p.id === preference.lightThemeId);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setTheme(p.id)}
                className={cn(
                  "flex flex-col gap-2.5 rounded-2xl border-2 bg-app-panel p-2.5 text-left",
                  inUse ? "border-app-accent" : "border-app-border hover:border-app-border-strong",
                )}
              >
                <div
                  className="flex h-[92px] overflow-hidden rounded-[calc(10px*var(--radius-scale))] border"
                  style={{ background: c.panel, borderColor: c.border }}
                >
                  <div className="flex w-[32%] flex-col gap-1.5 p-2" style={{ background: c.sidebar }}>
                    <div className="h-2 rounded" style={{ background: c.field }} />
                    <div className="h-2 rounded" style={{ background: mix(c.accent, c.panel, 0.18) }} />
                    <div className="h-2 rounded" style={{ background: c.field }} />
                  </div>
                  <div className="flex flex-1 flex-col justify-center gap-[7px] p-2.5">
                    <div className="h-2.5 w-[62%] rounded-full" style={{ background: c.field }} />
                    <div className="h-2.5 w-[44%] self-end rounded-full" style={{ background: c.accent }} />
                    <div className="h-2.5 w-[54%] rounded-full" style={{ background: c.field }} />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="flex-1 truncate text-[15px] font-extrabold text-app-text-strong">{p.name}</span>
                  {selected && (
                    <span className="rounded-full bg-app-accent px-2 py-0.5 text-[11px] font-extrabold text-app-accent-fg">
                      {t("settings.appearance.inUse")}
                    </span>
                  )}
                  {standby && (
                    <span
                      title={t(p.mode === "dark" ? "settings.appearance.standbyDark" : "settings.appearance.standbyLight")}
                      className="flex items-center gap-1 rounded-full bg-app-field px-2 py-0.5 text-[11px] font-bold text-app-text-muted"
                    >
                      {p.mode === "dark" ? <Moon className="size-3" /> : <Sun className="size-3" />}
                      {t(p.mode === "dark" ? "settings.appearance.modeDark" : "settings.appearance.modeLight")}
                    </span>
                  )}
                </div>
                {p.description && <div className="text-xs leading-snug text-app-text-muted">{p.description}</div>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h2 className={cn(sectionLabelClass, "flex-1")}>{t("settings.appearance.colors")}</h2>
          {preference.customAccent && (
            <button
              type="button"
              onClick={() => setCustomAccent(null)}
              className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-app-accent-text hover:bg-app-field"
            >
              {t("settings.appearance.resetAccent")}
            </button>
          )}
        </div>
        <div className="rounded-2xl border border-app-border bg-app-panel px-5 py-1.5">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center gap-3.5 border-b border-app-border py-3 last:border-b-0">
              <div className="size-[30px] rounded-[calc(9px*var(--radius-scale))] border border-app-border-strong" style={{ background: r.hex }} />
              <div className="flex-1 text-[15px] font-semibold text-app-text">{r.label}</div>
              <code className="rounded-lg bg-app-field px-2.5 py-1 font-mono text-[13px] text-app-text-soft">{r.hex}</code>
              {r.editable ? (
                <label
                  title={t("settings.appearance.customAccent")}
                  className="relative flex size-9 cursor-pointer items-center justify-center rounded-[calc(10px*var(--radius-scale))] text-app-text-muted hover:bg-app-field"
                >
                  <Pencil className="size-[18px]" strokeWidth={1.8} />
                  <input
                    type="color"
                    aria-label={t("settings.appearance.customAccent")}
                    value={r.hex.slice(0, 7)}
                    onChange={(e) => setCustomAccent(e.target.value)}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                  />
                </label>
              ) : (
                <span className="size-9" />
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className={cn(sectionLabelClass, "flex-1")}>{t("settings.appearance.config")}</h2>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            data-testid="theme-import-input"
            className="hidden"
            onChange={(e) => {
              void onImportFile(e.target.files?.[0]);
              e.target.value = ""; // permette di reimportare lo stesso file
            }}
          />
          <button type="button" onClick={() => fileInput.current?.click()} className={cn(outlineButtonClass, "h-[38px] px-3.5 text-sm")}>
            {t("settings.appearance.import")}
          </button>
          <button type="button" onClick={() => void onExport()} className={cn(outlineButtonClass, "h-[38px] px-3.5 text-sm")}>
            {t("settings.appearance.export")}
          </button>
        </div>
        {message && (
          <p role={message.kind === "error" ? "alert" : "status"} className={cn("text-sm", message.kind === "error" ? "text-destructive" : "text-app-online")}>
            {message.text}
          </p>
        )}
        <pre className="max-h-60 overflow-auto rounded-[calc(14px*var(--radius-scale))] border border-app-border bg-app-sidebar p-4 font-mono text-[12.5px] leading-relaxed text-app-text-soft">
          {json}
        </pre>
      </section>
    </div>
  );
}
