import { useMessageNotifications } from "@/hooks/use-message-notifications";
import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { PanelLeftOpen, Pencil, X } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Avatar, GroupAvatar } from "@/components/avatar";
import { ConversationList } from "@/components/conversation-list";
import { ConversationView } from "@/components/conversation-view";
import { EditGroupModal } from "@/components/edit-group-modal";
import { GroupInfoModal } from "@/components/group-info-modal";
import { ProfileModal } from "@/components/profile-modal";
import { TranscriptPanel } from "@/components/transcript-panel";
import { GroupModal } from "@/components/group-modal";
import { InviteModal } from "@/components/invite-modal";
import { useSidebar } from "@/hooks/use-sidebar";
import { useI18n } from "@/i18n/i18n-provider";
import { openChatWindow } from "@/lib/popout";
import { useConversationsLastSeen, usePresence, usePresenceHeartbeat } from "@/lib/presence";
import { cn } from "@/lib/utils";

export type ConversationItem = NonNullable<FunctionReturnType<typeof api.conversations.list>>[number];

type ConversationId = Id<"conversations">;
type Side = "left" | "right";

/** Quanti pannelli affiancati al massimo. */
const MAX_PANES = 3;
/** Larghezza minima di un pannello, in pixel, quando si ridimensiona. */
const MIN_PANE_PX = 280;

/**
 * Pagina Chat: barra laterale, schede delle chat aperte e uno o più pannelli affiancati.
 * Per dividere la vista si trascina una scheda sulla metà sinistra o destra di una chat già aperta.
 */
export function ChatApp({
  onOpenSettings,
  onOpenReleaseNotes,
  onOpenPreferences,
}: {
  onOpenSettings: () => void;
  onOpenReleaseNotes: () => void;
  onOpenPreferences: () => void;
}) {
  const sidebar = useSidebar();
  const { t } = useI18n();
  usePresenceHeartbeat();
  const presence = usePresence();
  const lastSeen = useConversationsLastSeen();
  const me = useQuery(api.users.me);
  const conversations = useQuery(api.conversations.list);
  useMessageNotifications(conversations);
  const friends = useQuery(api.friends.list);

  const [tabs, setTabs] = useState<ConversationId[]>([]);
  /** Chat mostrate, da sinistra a destra. Sempre almeno un pannello (può essere vuoto). */
  const [panes, setPanes] = useState<(ConversationId | null)[]>([null]);
  const [focus, setFocus] = useState(0);
  const [modal, setModal] = useState<"invite" | "group" | null>(null);
  const [editGroupId, setEditGroupId] = useState<Id<"conversations"> | null>(null);
  /** Informazioni aperte dalla scheda: il gruppo, oppure il profilo della persona (anche da un membro del gruppo). */
  const [groupInfoId, setGroupInfoId] = useState<Id<"conversations"> | null>(null);
  const [infoProfileId, setInfoProfileId] = useState<Id<"profiles"> | null>(null);
  /** Le chat con il pannello delle informazioni e dei media aperto (si apre e si chiude dalla foto nella scheda). */
  const [infoOpen, setInfoOpen] = useState<Set<Id<"conversations">>>(new Set());
  const setInfo = (id: Id<"conversations">, open: boolean) =>
    setInfoOpen((prev) => {
      if (prev.has(id) === open) return prev;
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  const showInfo = (id: Id<"conversations">) => setInfo(id, !infoOpen.has(id));

  // trascinamento di una scheda
  const [dragId, setDragId] = useState<ConversationId | null>(null);
  const [hover, setHover] = useState<{ pane: number; side: Side } | null>(null);

  // Larghezze relative dei pannelli (flex-grow). Se il numero di pannelli cambia si torna a parti uguali.
  const [weights, setWeights] = useState<number[]>([1]);
  const sizes = weights.length === panes.length ? weights : panes.map(() => 1);
  const rowRef = useRef<HTMLDivElement>(null);
  const resizing = useRef<{ index: number; startX: number; start: number[]; width: number } | null>(null);
  const [resizeIndex, setResizeIndex] = useState<number | null>(null);

  /** `index` è il pannello a destra del divisore trascinato. */
  function onDividerDown(e: PointerEvent<HTMLDivElement>, index: number) {
    if (e.button !== 0 || !rowRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizing.current = { index, startX: e.clientX, start: sizes, width: rowRef.current.getBoundingClientRect().width };
    setResizeIndex(index);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
  }

  function onDividerMove(e: PointerEvent<HTMLDivElement>) {
    const r = resizing.current;
    if (!r) return;
    const total = r.start.reduce((a, b) => a + b, 0);
    const min = Math.min((MIN_PANE_PX / r.width) * total, total / r.start.length);
    const left = r.index - 1;
    const pair = r.start[left] + r.start[r.index];
    const delta = ((e.clientX - r.startX) / r.width) * total;
    const nextLeft = Math.min(Math.max(r.start[left] + delta, min), pair - min);
    setWeights(r.start.map((w, i) => (i === left ? nextLeft : i === r.index ? pair - nextLeft : w)));
  }

  function onDividerUp(e: PointerEvent<HTMLDivElement>) {
    if (!resizing.current) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    resizing.current = null;
    setResizeIndex(null);
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
  }

  const split = panes.length > 1;
  const activeIndex = Math.min(focus, panes.length - 1);
  const byId = useMemo(() => new Map((conversations ?? []).map((c) => [c._id, c])), [conversations]);

  function openChat(id: ConversationId) {
    setTabs((prev) => (prev.includes(id) ? prev : [...prev, id]));
    const existing = panes.indexOf(id);
    if (existing >= 0) {
      setFocus(existing); // già visibile: basta darle il focus
      return;
    }
    setPanes((prev) => prev.map((p, i) => (i === activeIndex ? id : p)));
  }

  function closeTab(id: ConversationId) {
    const index = tabs.indexOf(id);
    const remaining = tabs.filter((tab) => tab !== id);
    setTabs(remaining);
    if (!panes.includes(id)) return;

    if (panes.length > 1) {
      // il pannello sparisce e gli altri si allargano
      setPanes(panes.filter((p) => p !== id));
      setFocus(Math.min(activeIndex, panes.length - 2));
    } else {
      setPanes([remaining[index] ?? remaining[index - 1] ?? null]);
    }
  }

  /** Può la scheda trascinata essere rilasciata su questo pannello? */
  function canDropOn(paneIndex: number): boolean {
    const target = panes[paneIndex];
    if (!dragId || !target || target === dragId) return false;
    return panes.includes(dragId) || panes.length < MAX_PANES;
  }

  function dropTab(paneIndex: number, side: Side) {
    const target = panes[paneIndex];
    if (!dragId || !target || target === dragId) return;
    const without = panes.filter((p) => p !== dragId);
    const at = without.indexOf(target) + (side === "right" ? 1 : 0);
    const next = [...without];
    next.splice(at, 0, dragId);
    setPanes(next);
    setFocus(at);
  }

  function endDrag() {
    setDragId(null);
    setHover(null);
  }

  // Durante il trascinamento ricordiamo se il puntatore è uscito dalla finestra.
  const leftWindow = useRef(false);
  useEffect(() => {
    if (!dragId) return;
    leftWindow.current = false;
    const onLeave = (e: globalThis.DragEvent) => {
      if (e.relatedTarget === null) leftWindow.current = true;
    };
    const onInside = () => {
      leftWindow.current = false;
    };
    document.addEventListener("dragleave", onLeave);
    document.addEventListener("dragenter", onInside);
    document.addEventListener("dragover", onInside);
    return () => {
      document.removeEventListener("dragleave", onLeave);
      document.removeEventListener("dragenter", onInside);
      document.removeEventListener("dragover", onInside);
    };
  }, [dragId]);

  /** Scheda rilasciata fuori dalla finestra: la chat si apre in una finestra tutta sua. */
  function onTabDragEnd(e: DragEvent, id: ConversationId) {
    const outside =
      e.clientX < 0 || e.clientY < 0 || e.clientX > window.innerWidth || e.clientY > window.innerHeight;
    const popOut = e.dataTransfer.dropEffect === "none" && (leftWindow.current || outside);
    endDrag();
    if (!popOut) return;
    const title = byId.get(id)?.title ?? "Chat";
    void openChatWindow(id, title).then((opened) => {
      if (opened) closeTab(id);
    });
  }

  const selectedIds = new Set<ConversationId>(panes.filter((p): p is ConversationId => p !== null));

  return (
    <div className="flex h-full min-h-0">
      <ConversationList
        me={me}
        conversations={conversations}
        selectedIds={selectedIds}
        pendingRequests={friends?.incoming.length ?? 0}
        onSelect={openChat}
        onOpenInvite={() => setModal("invite")}
        onOpenGroup={() => setModal("group")}
        onEditGroup={setEditGroupId}
        onOpenSettings={onOpenSettings}
        onOpenReleaseNotes={onOpenReleaseNotes}
        onOpenPreferences={onOpenPreferences}
      />

      <section className="flex min-w-0 flex-1 flex-col bg-app-panel">
        {/* Schede delle chat aperte, con lo stato di chi c'è dentro: trascinale su un pannello per dividere la vista */}
        <div className="flex h-[58px] shrink-0 items-end gap-1 overflow-x-auto bg-app-bg px-2.5 pt-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {sidebar.hidden && (
            <button
              type="button"
              aria-label={t("sidebar.show")}
              title={t("sidebar.show")}
              onClick={() => sidebar.setHidden(false)}
              className="mr-1 mb-1.5 flex size-9 shrink-0 items-center justify-center rounded-[calc(10px*var(--radius-scale))] text-app-text-muted hover:bg-app-field hover:text-app-text"
            >
              <PanelLeftOpen className="size-5" strokeWidth={1.8} />
            </button>
          )}
          {tabs.map((id) => {
            const c = byId.get(id);
            if (!c) return null;
            const focused = id === panes[activeIndex];
            const shown = panes.includes(id);
            const status = c.kind === "group" ? presence.group(c.memberCount, lastSeen.get(c._id) ?? []) : presence.person(lastSeen.get(c._id)?.[0]);
            return (
              <div
                key={id}
                draggable
                onDragStart={(e: DragEvent<HTMLDivElement>) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", c.title);
                  setDragId(id);
                }}
                onDragEnd={(e) => onTabDragEnd(e, id)}
                className={cn(
                  "group/tab flex h-12 max-w-[250px] min-w-[96px] shrink cursor-grab items-center rounded-t-xl pr-1 pl-1 active:cursor-grabbing",
                  focused ? "bg-app-panel" : shown ? "bg-app-panel/50 hover:bg-app-panel/70" : "hover:bg-app-panel/30",
                  dragId === id && "opacity-40",
                )}
              >
                {/* Un clic sulla scheda già aperta (o sulla sua foto) mostra il profilo della persona o le informazioni del gruppo. */}
                <button
                  type="button"
                  title={focused ? t("tabs.info") : undefined}
                  onClick={() => {
                    if (focused) showInfo(id);
                    else openChat(id);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 pr-1 pl-2 text-left"
                >
                  <span
                    title={t("tabs.info")}
                    onClick={(e) => {
                      e.stopPropagation();
                      // Da una scheda non aperta: la chat si porta davanti e il pannello si apre (non si richiude).
                      if (!focused) {
                        openChat(id);
                        setInfo(id, true);
                      } else showInfo(id);
                    }}
                    className="relative shrink-0 cursor-pointer rounded-full transition-[box-shadow] hover:shadow-[0_0_0_2px_var(--color-app-accent)]"
                  >
                    {c.kind === "group" ? <GroupAvatar size={30} icon={c.icon} /> : <Avatar name={c.title} index={c.avatarIndex} src={c.peerAvatarUrl} size={30} />}
                    {status.online && c.kind === "direct" && (
                      <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-app-panel bg-app-online" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[13.5px] leading-tight", focused ? "font-bold text-app-text-strong" : "font-semibold text-app-text")}>
                      {c.title}
                    </span>
                    <span className={cn("block truncate text-[11.5px] leading-tight", status.online ? "font-semibold text-app-online" : "text-app-text-dim")}>
                      {status.text}
                    </span>
                  </span>
                </button>
                {c.kind === "group" && (
                  <button
                    type="button"
                    aria-label={t("group.edit")}
                    title={t("group.edit")}
                    onClick={() => setEditGroupId(id)}
                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-app-text-dim opacity-0 group-hover/tab:opacity-100 hover:bg-app-field hover:text-app-text focus-visible:opacity-100"
                  >
                    <Pencil className="size-3.5" strokeWidth={2.2} />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={t("tabs.close", { name: c.title })}
                  onClick={() => closeTab(id)}
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-md text-app-text-dim hover:bg-app-field hover:text-app-text",
                    !focused && "opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100",
                  )}
                >
                  <X className="size-3.5" strokeWidth={2.4} />
                </button>
              </div>
            );
          })}
        </div>

        {/* Pannelli affiancati */}
        <div ref={rowRef} className="flex min-h-0 flex-1">
          {panes.map((id, i) => (
            <div
              key={id ?? `empty-${i}`}
              onMouseDownCapture={() => setFocus(i)}
              style={{ flex: `${sizes[i]} 1 0%` }}
              className={cn("relative flex min-h-0 min-w-0 flex-col", i > 0 && "border-l border-app-border")}
            >
              {i > 0 && (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={t("layout.resize")}
                  onPointerDown={(e) => onDividerDown(e, i)}
                  onPointerMove={onDividerMove}
                  onPointerUp={onDividerUp}
                  onPointerCancel={onDividerUp}
                  onDoubleClick={() => setWeights(panes.map(() => 1))}
                  className={cn(
                    "absolute inset-y-0 -left-[3px] z-30 w-1.5 cursor-col-resize transition-colors hover:bg-app-accent/40",
                    resizeIndex === i && "bg-app-accent/60",
                    dragId && "pointer-events-none",
                  )}
                />
              )}
              {split && <div className={cn("h-[3px] shrink-0", activeIndex === i ? "bg-app-accent" : "bg-transparent")} />}
              {id ? (
                <ConversationView
                  key={id}
                  conversationId={id}
                  onOpenPreferences={onOpenPreferences}
                  infoPanel={infoOpen.has(id) ? { onClose: () => setInfo(id, false), onGroupInfo: () => setGroupInfoId(id) } : null}
                />
              ) : (
                <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-app-text-muted">
                  {t("chat.select")}
                </div>
              )}

              {/* Zone di rilascio: metà sinistra e metà destra, visibili solo durante il trascinamento */}
              {canDropOn(i) && (
                <div className="absolute inset-0 z-20 flex" onDragLeave={() => setHover(null)}>
                  {(["left", "right"] as Side[]).map((side) => {
                    const active = hover?.pane === i && hover.side === side;
                    return (
                      <div
                        key={side}
                        data-testid={`tab-drop-${side}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (!active) setHover({ pane: i, side });
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          dropTab(i, side);
                          endDrag();
                        }}
                        className={cn(
                          "m-1.5 flex-1 rounded-xl border-2 border-dashed transition-colors",
                          active ? "border-app-accent bg-app-accent/25" : "border-app-border-strong/60 bg-app-bg/40",
                        )}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <TranscriptPanel />

      {modal === "invite" && <InviteModal onClose={() => setModal(null)} onOpenChat={openChat} />}
      {editGroupId && byId.get(editGroupId) && (
        <EditGroupModal
          conversationId={editGroupId}
          name={byId.get(editGroupId)!.title}
          icon={byId.get(editGroupId)!.icon}
          visibility={byId.get(editGroupId)!.visibility ?? "private"}
          canDelete={byId.get(editGroupId)!.createdByMe}
          onDeleted={() => closeTab(editGroupId)}
          onClose={() => setEditGroupId(null)}
        />
      )}
      {groupInfoId && byId.get(groupInfoId) && (
        <GroupInfoModal
          conversationId={groupInfoId}
          icon={byId.get(groupInfoId)!.icon}
          onOpenProfile={(profileId) => {
            setGroupInfoId(null);
            setInfoProfileId(profileId);
          }}
          onEdit={() => {
            setGroupInfoId(null);
            setEditGroupId(groupInfoId);
          }}
          onClose={() => setGroupInfoId(null)}
        />
      )}
      {infoProfileId && <ProfileModal profileId={infoProfileId} onClose={() => setInfoProfileId(null)} />}
      {modal === "group" && <GroupModal onClose={() => setModal(null)} onOpenChat={openChat} />}
    </div>
  );
}
