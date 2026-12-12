import { useQuery } from "convex/react";
import { Globe, Lock, Pencil } from "lucide-react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Avatar, GroupAvatar } from "@/components/avatar";
import { Modal } from "@/components/modal";
import { useI18n } from "@/i18n/i18n-provider";
import { useMembersLastSeen, usePresence } from "@/lib/presence";
import { outlineButtonClass, sectionLabelClass } from "@/lib/ui-classes";
import { cn } from "@/lib/utils";

/** Le informazioni di un gruppo (dalla sua scheda): icona, nome, visibilità e membri, ognuno con il suo stato. */
export function GroupInfoModal({
  conversationId,
  icon,
  onOpenProfile,
  onEdit,
  onClose,
}: {
  conversationId: Id<"conversations">;
  icon: string | null;
  /** Un clic su un membro apre il suo profilo. */
  onOpenProfile: (profileId: Id<"profiles">) => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const presence = usePresence();
  const info = useQuery(api.conversations.get, { conversationId });
  const lastSeen = useMembersLastSeen(conversationId);

  if (info === undefined) return <Modal title="" onClose={onClose}><div className="h-40" /></Modal>;
  if (info === null) return null;

  const others = info.members.filter((m) => m._id !== info.myProfileId);
  const status = presence.group(info.members.length, others.flatMap((m) => lastSeen.get(m._id) ?? []));
  // Prima chi è online, poi gli altri; tu in fondo.
  const members = [...info.members].sort((a, b) => {
    const rank = (m: (typeof info.members)[number]) => (m._id === info.myProfileId ? 2 : presence.person(lastSeen.get(m._id)).online ? 0 : 1);
    return rank(a) - rank(b) || a.name.localeCompare(b.name);
  });

  return (
    <Modal title={t("group.infoTitle")} onClose={onClose}>
      <div className="flex items-center gap-4">
        <GroupAvatar size={72} icon={icon} className="rounded-[calc(20px*var(--radius-scale))]" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xl font-extrabold text-app-text-strong">{info.title}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-app-text-muted">
            <span className="inline-flex items-center gap-1">
              {info.visibility === "public" ? <Globe className="size-3.5" strokeWidth={2.2} /> : <Lock className="size-3.5" strokeWidth={2.2} />}
              {t(info.visibility === "public" ? "group.public" : "group.private")}
            </span>
            <span>·</span>
            <span className={cn(status.online && "font-semibold text-app-online")}>{status.text}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={sectionLabelClass}>
          {t("group.membersTitle")} · {info.members.length}
        </span>
        <div className="flex flex-col gap-0.5">
          {members.map((m) => {
            const me = m._id === info.myProfileId;
            const s = presence.person(lastSeen.get(m._id));
            return (
              <button
                key={m._id}
                type="button"
                onClick={() => onOpenProfile(m._id)}
                className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-app-field"
              >
                <span className="relative shrink-0">
                  <Avatar name={m.name} index={m.avatarIndex} src={m.avatarUrl} size={36} accent={me} />
                  {s.online && !me && <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-app-panel bg-app-online" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-app-text-strong">
                    {m.name}
                    {me && <span className="ml-1.5 font-semibold text-app-text-dim">{t("group.you")}</span>}
                  </span>
                  <span className={cn("block truncate text-xs", s.online && !me ? "font-semibold text-app-online" : "text-app-text-dim")}>
                    {m.bio ?? (me ? "" : s.text)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <button type="button" onClick={onEdit} className={cn(outlineButtonClass, "flex h-10 items-center justify-center gap-2 self-start px-4 text-sm")}>
        <Pencil className="size-4" strokeWidth={2} />
        {t("group.edit")}
      </button>
    </Modal>
  );
}
