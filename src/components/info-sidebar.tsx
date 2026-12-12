import { useEffect, useMemo, useState } from "react";
import { usePaginatedQuery, useQuery } from "convex/react";
import { ChevronLeft, ChevronRight, Info, Loader2, Maximize2, Play, UserRound, X } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Avatar, GroupAvatar } from "@/components/avatar";
import type { LightboxItem } from "@/components/media-lightbox";
import { useI18n } from "@/i18n/i18n-provider";
import type { DrawerLayout } from "@/lib/match-drawer";
import { lastPage, mediaPage, MEDIA_PER_PAGE } from "@/lib/media-pages";
import { useMembersLastSeen, usePresence } from "@/lib/presence";
import { cn } from "@/lib/utils";

/** Quanti messaggi con allegati chiedere al server ogni volta: un messaggio può avere più foto. */
const FETCH_BATCH = 8;
export const INFO_SIDEBAR_WIDTH = 320;

/**
 * Pannello a destra della chat (dalla foto nella scheda): chi è la persona o com'è il gruppo,
 * poi i media della chat 4 alla volta, con le pagine e il pulsante per vederli tutti a tutta pagina.
 * Sta nella riga sotto la fila dei chip del calcio, come il drawer delle partite, e come lui copre la chat se è stretta.
 */
export function InfoSidebar({
  conversationId,
  layout,
  onClose,
  onOpenMedia,
  onOpenAll,
  onOpenProfile,
  onGroupInfo,
}: {
  conversationId: Id<"conversations">;
  layout: DrawerLayout;
  onClose: () => void;
  onOpenMedia: (item: LightboxItem) => void;
  /** Apre i media a tutta pagina (la libreria della chat). */
  onOpenAll: () => void;
  onOpenProfile: (profileId: Id<"profiles">) => void;
  onGroupInfo?: () => void;
}) {
  const { t, locale } = useI18n();
  const presence = usePresence();
  const info = useQuery(api.conversations.get, { conversationId });
  const lastSeen = useMembersLastSeen(conversationId);
  const { results, status, loadMore } = usePaginatedQuery(api.library.media, { conversationId }, { initialNumItems: FETCH_BATCH });
  const items = useMemo(() => results.flatMap((m) => m.attachments.map((a, i) => ({ ...a, key: `${m._id}-${i}`, author: m.authorName, at: m._creationTime }))), [results]);
  const [page, setPage] = useState(0);

  // Una chat diversa riparte dalla prima pagina.
  useEffect(() => setPage(0), [conversationId]);

  const canLoadMore = status === "CanLoadMore";
  const view = mediaPage(items, page, canLoadMore || status === "LoadingMore");
  useEffect(() => {
    if (view.needsMore && canLoadMore) loadMore(FETCH_BATCH);
  }, [view.needsMore, canLoadMore, loadMore]);
  // Se i media spariscono (eliminati) e la pagina resta vuota, si torna all'ultima che ne ha.
  useEffect(() => {
    if (page > 0 && view.shown.length === 0 && status !== "LoadingMore" && status !== "LoadingFirstPage") setPage(lastPage(items.length));
  }, [page, view.shown.length, items.length, status]);

  const others = info ? info.members.filter((m) => m._id !== info.myProfileId) : [];
  const peer = info?.kind === "direct" ? others[0] : undefined;
  const status_ = !info
    ? null
    : info.kind === "group"
      ? presence.group(info.members.length, others.flatMap((m) => lastSeen.get(m._id) ?? []))
      : presence.person(lastSeen.get(peer?._id ?? ""));
  const date = (ms: number) => new Date(ms).toLocaleDateString(locale, { day: "numeric", month: "short" });
  const waitingForPage = view.shown.length < MEDIA_PER_PAGE && status === "LoadingMore";

  return (
    <aside
      aria-label={t("info.title")}
      data-testid="info-sidebar"
      style={layout === "beside" ? { width: INFO_SIDEBAR_WIDTH } : undefined}
      className={cn(
        "z-30 flex min-h-0 flex-col bg-app-panel",
        layout === "beside" ? "h-full shrink-0 border-l border-app-border-strong" : "absolute inset-0",
      )}
    >
      <header className="flex shrink-0 items-center gap-2 px-4 pt-3.5 pb-2">
        <span className="flex-1 text-sm font-extrabold text-app-text-strong">{t("info.title")}</span>
        <button
          type="button"
          aria-label={t("common.close")}
          title={t("common.close")}
          onClick={onClose}
          className="flex size-8 items-center justify-center rounded-lg text-app-text-muted hover:bg-app-field hover:text-app-text"
        >
          <X className="size-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5">
        {/* Chi è / com'è il gruppo */}
        {info && (
          <div className="flex flex-col items-center gap-2 pt-2 pb-4 text-center">
            {info.kind === "group" ? (
              <GroupAvatar size={88} icon={info.icon} className="rounded-[calc(24px*var(--radius-scale))]" />
            ) : (
              <Avatar name={peer?.name ?? info.title} index={peer?.avatarIndex ?? 0} src={peer?.avatarUrl ?? null} size={88} />
            )}
            <div className="max-w-full truncate text-lg font-extrabold text-app-text-strong">{info.title}</div>
            {status_ && <div className={cn("text-xs", status_.online ? "font-semibold text-app-online" : "text-app-text-muted")}>{status_.text}</div>}
            {peer?.bio && <p className="line-clamp-3 text-[13px] text-app-text-soft">{peer.bio}</p>}
            {info.kind === "group" ? (
              onGroupInfo && (
                <button type="button" onClick={onGroupInfo} className="mt-1 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-app-accent-text hover:bg-app-field">
                  <Info className="size-4" strokeWidth={2} />
                  {t("group.infoTitle")}
                </button>
              )
            ) : (
              peer && (
                <button type="button" onClick={() => onOpenProfile(peer._id)} className="mt-1 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-app-accent-text hover:bg-app-field">
                  <UserRound className="size-4" strokeWidth={2} />
                  {t("info.profile")}
                </button>
              )
            )}
          </div>
        )}

        {/* Media: anteprima dei 4 più recenti, poi le pagine */}
        <section aria-label={t("library.media")} className="border-t border-app-border pt-4">
          <div className="mb-2.5 flex items-center gap-2">
            <span className="flex-1 text-xs font-bold tracking-wide text-app-text-dim uppercase">{t("library.media")}</span>
            <button
              type="button"
              onClick={onOpenAll}
              title={t("info.openAll")}
              className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-app-accent-text hover:bg-app-field"
            >
              <Maximize2 className="size-3.5" strokeWidth={2.2} />
              {t("info.openAll")}
            </button>
          </div>

          {status === "LoadingFirstPage" ? (
            <div className="grid grid-cols-2 gap-2">
              {Array.from({ length: MEDIA_PER_PAGE }, (_, i) => (
                <div key={i} className="aspect-square animate-pulse rounded-xl bg-app-field" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-app-text-muted">{t("library.noMedia")}</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                {view.shown.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    title={`${a.name} · ${a.author} · ${date(a.at)}`}
                    onClick={() => onOpenMedia({ url: a.url, type: a.type, name: a.name })}
                    className="group relative aspect-square overflow-hidden rounded-xl bg-app-field"
                  >
                    {a.type === "image" ? (
                      <img src={a.url} alt={a.name} loading="lazy" className="size-full object-cover transition-transform group-hover:scale-105" />
                    ) : (
                      <>
                        <video src={`${a.url}#t=0.1`} preload="metadata" muted playsInline className="size-full object-cover" />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                          <span className="flex size-8 items-center justify-center rounded-full bg-black/60 text-white">
                            <Play className="size-3.5 fill-current" />
                          </span>
                        </span>
                      </>
                    )}
                  </button>
                ))}
                {waitingForPage &&
                  Array.from({ length: MEDIA_PER_PAGE - view.shown.length }, (_, i) => <div key={`wait-${i}`} className="aspect-square animate-pulse rounded-xl bg-app-field" />)}
              </div>

              {(view.hasPrev || view.hasNext) && (
                <nav aria-label={t("info.pages")} className="mt-3 flex items-center justify-between">
                  <button
                    type="button"
                    aria-label={t("info.prev")}
                    title={t("info.prev")}
                    disabled={!view.hasPrev}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="flex size-8 items-center justify-center rounded-lg text-app-text-muted hover:bg-app-field hover:text-app-text disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <ChevronLeft className="size-4" strokeWidth={2.2} />
                  </button>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-app-text-muted tabular-nums" aria-live="polite">
                    {status === "LoadingMore" && <Loader2 className="size-3 animate-spin" />}
                    {t("info.page", { n: page + 1 })}
                  </span>
                  <button
                    type="button"
                    aria-label={t("info.next")}
                    title={t("info.next")}
                    disabled={!view.hasNext}
                    onClick={() => setPage((p) => p + 1)}
                    className="flex size-8 items-center justify-center rounded-lg text-app-text-muted hover:bg-app-field hover:text-app-text disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <ChevronRight className="size-4" strokeWidth={2.2} />
                  </button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
    </aside>
  );
}
