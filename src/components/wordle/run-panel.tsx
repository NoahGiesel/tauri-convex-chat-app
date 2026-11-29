import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import { PANEL_MAX, PANEL_MIN, usePanelWidth } from "@/lib/wordle-dock";
import { WordleRunWindow } from "./run-window";

/** La Run nel pannello a destra della chat, largo quanto si trascina il suo bordo sinistro. */
export function WordleRunPanel({ conversationId, duelId }: { conversationId: string; duelId: string }) {
  const { t } = useI18n();
  const [width, setWidth, resetWidth] = usePanelWidth();
  const [dragging, setDragging] = useState(false);
  const asideRef = useRef<HTMLElement>(null);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragging || !asideRef.current) return;
    setWidth(asideRef.current.getBoundingClientRect().right - e.clientX);
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(false);
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowLeft") setWidth(width + 16);
    else if (e.key === "ArrowRight") setWidth(width - 16);
    else if (e.key === "Home") resetWidth();
    else return;
    e.preventDefault();
  }

  return (
    <aside
      ref={asideRef}
      data-testid="wordle-run-panel"
      aria-label={t("wordle.title")}
      style={{ width }}
      className="relative flex shrink-0 flex-col border-l border-app-border bg-app-panel"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("wordle.resizePanel")}
        aria-valuenow={width}
        aria-valuemin={PANEL_MIN}
        aria-valuemax={PANEL_MAX}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={resetWidth}
        onKeyDown={onKeyDown}
        className={cn(
          "absolute inset-y-0 -left-[3px] z-10 w-1.5 cursor-col-resize outline-none transition-colors hover:bg-app-accent/40 focus-visible:bg-app-accent/60",
          dragging && "bg-app-accent/60",
        )}
      />
      <div className="min-h-0 flex-1">
        <WordleRunWindow key={duelId} duelId={duelId} conversationId={conversationId} embedded />
      </div>
    </aside>
  );
}
