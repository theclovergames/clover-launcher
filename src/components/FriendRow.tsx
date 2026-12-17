import { Play, Send, Star } from "lucide-react";
import { useState } from "react";

import { CONTEXT, ConversationMenuItems, type FriendMenuActions, RightClickMenu } from "@/components/FriendMenu";
import { StatusDot } from "@/components/StatusMenu";
import { AVAILABILITIES, shownStatus } from "@/lib/availability";
import { iconButton } from "@/lib/buttons";
import { headUrl, presence } from "@/lib/friends";
import { cn } from "@/lib/utils";
import type { ChatFriend, ModeStatus } from "@/types";

/**
 * Ami : tête, pseudo, où il est ; « Rejoindre » s'il l'accepte et que son serveur a une adresse
 * directe, ou s'il ouvre un serveur aux amis (`onJoinHosting`), « Écrire » ouvre sa conversation.
 * Avec `menu`, un clic droit reprend ces actions et celles des Messages (notifications, retirer,
 * bloquer). Profil et accueil.
 */
export function FriendRow({ friend, mode, playBusy, onJoin, onJoinHosting, onWrite, onOpen, menu }: { friend: ChatFriend & { favorite?: boolean }; mode: Pick<ModeStatus, "id" | "name" | "quickPlay"> | undefined; playBusy: boolean; onJoin: (mode: string) => void; onJoinHosting?: (code: string) => void; onWrite?: () => void; onOpen?: () => void; menu?: FriendMenuActions }) {
  const where = presence(friend, mode?.name);
  const [missingHead, setMissingHead] = useState<string | null>(null);
  const shown = shownStatus(friend);
  const joinable = friend.canJoin && mode?.quickPlay === true;
  const hosting = !joinable && onJoinHosting ? friend.hosting : null;
  const join =
    joinable && mode
      ? { label: `Rejoindre sur ${mode.name}`, disabled: playBusy, onSelect: () => onJoin(mode.id) }
      : hosting && onJoinHosting
        ? { label: `Rejoindre « ${hosting.name} »`, disabled: playBusy, onSelect: () => onJoinHosting(hosting.code) }
        : undefined;
  return (
    <RightClickMenu label={`Actions pour ${friend.name}`} menu={menu && <ConversationMenuItems parts={CONTEXT} actions={{ onOpen: onWrite, openLabel: "Écrire", onProfile: onOpen, join, ...menu }} />}>
      <li className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-white/[0.03]">
        <span className="relative grid size-9 shrink-0 place-items-center rounded-[4px] bg-secondary">
          {missingHead === friend.name ? (
            <span aria-hidden className="font-pixel text-sm">{friend.name.charAt(0).toUpperCase()}</span>
          ) : (
            <img src={headUrl(friend.name)} alt="" width={36} height={36} onError={() => setMissingHead(friend.name)} className={cn("pixelated size-9 rounded-[4px]", !shown && "opacity-60 grayscale-[35%]")} />
          )}
          <StatusDot availability={shown} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-1.5">
            {onOpen ? (
              <button type="button" onClick={onOpen} title={`Voir le profil de ${friend.name}`} className="truncate text-[13px] font-bold underline-offset-2 hover:underline">
                {friend.name}
              </button>
            ) : (
              <span className="truncate text-[13px] font-bold">{friend.name}</span>
            )}
            {friend.favorite && <Star className="size-3 shrink-0 fill-[#e8bc5c] text-[#e8bc5c]" aria-label="Favori" />}
          </span>
          <span className={cn("truncate text-[11px]", shown ? AVAILABILITIES[shown].text : "text-muted-foreground")}>
            {where}
            {hosting && <span className="text-primary"> · {hosting.name}</span>}
            {friend.status && <span className="text-muted-foreground italic"> · {friend.status}</span>}
          </span>
        </span>
        {joinable && mode && (
          <button
            type="button"
            disabled={playBusy}
            onClick={() => onJoin(mode.id)}
            title={`Rejoindre ${friend.name} sur ${mode.name}`}
            className="flex shrink-0 items-center gap-1 rounded-md border border-primary/35 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary transition-colors enabled:hover:bg-primary/20 disabled:opacity-60"
          >
            <Play className="size-3 fill-current" aria-hidden />
            Rejoindre
          </button>
        )}
        {hosting && onJoinHosting && (
          <button
            type="button"
            disabled={playBusy}
            onClick={() => onJoinHosting(hosting.code)}
            title={`Rejoindre ${hosting.world ? "le monde" : "le serveur"} « ${hosting.name} » de ${friend.name} (Minecraft ${hosting.minecraft})`}
            className="flex shrink-0 items-center gap-1 rounded-md border border-primary/35 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary transition-colors enabled:hover:bg-primary/20 disabled:opacity-60"
          >
            <Play className="size-3 fill-current" aria-hidden />
            Rejoindre
          </button>
        )}
        {onWrite && (
          <button
            type="button"
            onClick={onWrite}
            aria-label={`Écrire à ${friend.name}`}
            title={`Écrire à ${friend.name}`}
            className={cn(iconButton, "shrink-0")}
          >
            <Send className="size-4" aria-hidden />
          </button>
        )}
      </li>
    </RightClickMenu>
  );
}
