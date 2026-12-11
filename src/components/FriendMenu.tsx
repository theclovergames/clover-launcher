import { Archive, ArchiveRestore, Ban, Bell, BellOff, CheckCheck, Eraser, Play, Send, UserMinus, UserRound } from "lucide-react";
import { type ComponentType, type ReactNode, useState } from "react";

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { updateConversation } from "@/lib/messages";
import { type Confirmation, ConfirmDialog } from "@/screens/Dialogs";
import type { Conversation, Inbox } from "@/types";

/** Entrées d'un menu, du bouton « … » (DropdownMenu) ou du clic droit (ContextMenu) : mêmes actions dans les deux. */
export type MenuParts = {
  Item: ComponentType<{ destructive?: boolean; disabled?: boolean; onSelect?: () => void; className?: string; title?: string; "aria-label"?: string; children: ReactNode }>;
  Separator: ComponentType;
};
export const DROPDOWN: MenuParts = { Item: DropdownMenuItem, Separator: DropdownMenuSeparator };
export const CONTEXT: MenuParts = { Item: ContextMenuItem, Separator: ContextMenuSeparator };

/** Actions sur une conversation, depuis la liste, son en-tête ou l'accueil ; absentes si elles n'ont pas de sens ici. */
export type ConversationActions = {
  onOpen?: () => void;
  /** Libellé de `onOpen` : « Écrire » depuis l'accueil. */
  openLabel?: string;
  onProfile?: () => void;
  join?: { label: string; disabled: boolean; onSelect: () => void };
  onMarkRead?: () => void;
  /** Absent : pas d'archivage proposé (accueil). */
  archived?: boolean;
  muted: boolean;
  onState: (change: { archived?: boolean; muted?: boolean }) => void;
  onClear?: { disabled: boolean; onSelect: () => void };
  /** Ami actuel seulement (pas un ancien ami). */
  onRemoveFriend?: () => void;
  onBlock?: () => void;
};

export function ConversationMenuItems({ parts: { Item, Separator }, actions }: { parts: MenuParts; actions: ConversationActions }) {
  return (
    <>
      {actions.onOpen && (
        <Item onSelect={actions.onOpen}>
          <Send aria-hidden />
          {actions.openLabel ?? "Ouvrir la conversation"}
        </Item>
      )}
      {actions.onProfile && (
        <Item onSelect={actions.onProfile}>
          <UserRound aria-hidden />
          Voir le profil
        </Item>
      )}
      {actions.join && (
        <Item disabled={actions.join.disabled} onSelect={actions.join.onSelect}>
          <Play aria-hidden />
          {actions.join.label}
        </Item>
      )}
      <Separator />
      {actions.onMarkRead && (
        <Item onSelect={actions.onMarkRead}>
          <CheckCheck aria-hidden />
          Marquer comme lu
        </Item>
      )}
      {actions.archived !== undefined && (
        <Item onSelect={() => actions.onState({ archived: !actions.archived })}>
          {actions.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
          {actions.archived ? "Désarchiver" : "Archiver"}
        </Item>
      )}
      <Item onSelect={() => actions.onState({ muted: !actions.muted })}>
        {actions.muted ? <Bell aria-hidden /> : <BellOff aria-hidden />}
        {actions.muted ? "Rétablir les notifications" : "Couper les notifications"}
      </Item>
      {(actions.onClear || actions.onRemoveFriend || actions.onBlock) && <Separator />}
      {actions.onClear && (
        <Item destructive disabled={actions.onClear.disabled} onSelect={actions.onClear.onSelect}>
          <Eraser aria-hidden />
          Vider la conversation
        </Item>
      )}
      {actions.onRemoveFriend && (
        <Item destructive onSelect={actions.onRemoveFriend}>
          <UserMinus aria-hidden />
          Retirer des amis
        </Item>
      )}
      {actions.onBlock && (
        <Item destructive onSelect={actions.onBlock}>
          <Ban aria-hidden />
          Bloquer
        </Item>
      )}
    </>
  );
}

/** Clic droit sur `children` : le menu s'ouvre sous le curseur ; sans `menu`, rien ne change. */
export function RightClickMenu({ label, children, menu }: { label: string; children: ReactNode; menu: ReactNode }) {
  if (!menu) return children;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent aria-label={label}>{menu}</ContextMenuContent>
    </ContextMenu>
  );
}

/** Confirmation avant de bloquer, la même partout ; `friend` : c'est encore un ami. */
export function blockConfirmation(name: string, friend: boolean, onConfirm: () => void): Confirmation {
  return {
    title: `Bloquer ${name} ?`,
    description: `${friend ? `${name} ne fera plus partie de tes amis. ` : ""}Ses messages et ses demandes d'amis ne t'arriveront plus, comme avec /ignore en jeu. Tu pourras le débloquer depuis les Messages ou son profil.`,
    confirm: "Bloquer",
    action: "block",
    onConfirm,
  };
}

/** Actions propres à un ami, communes à ses menus. */
export type FriendMenuActions = Pick<ConversationActions, "muted" | "onState" | "onRemoveFriend" | "onBlock">;

/**
 * Couper les notifications, archiver, retirer ou bloquer un ami (ces deux-là après confirmation),
 * depuis les Messages comme depuis l'accueil. `onChanged` : ami retiré ou bloqué. `dialog` est à
 * afficher par l'appelant.
 */
export function useFriendActions({
  services = api,
  updateInbox,
  refreshInbox,
  onNotice,
  onChanged,
}: {
  services?: Pick<typeof api, "setConversationState" | "removeFriend" | "blockPlayer">;
  updateInbox: (change: (inbox: Inbox) => Inbox) => void;
  refreshInbox: () => Promise<void>;
  onNotice: (message: string) => void;
  onChanged?: () => void;
}) {
  const [confirm, setConfirm] = useState<Confirmation | null>(null);

  const setState = (conversation: Conversation, change: { archived?: boolean; muted?: boolean }) =>
    services
      .setConversationState(conversation.friend.uuid, change)
      .then(() => {
        updateInbox((current) => ({ ...current, conversations: updateConversation(current.conversations, conversation.friend.uuid, (entry) => ({ ...entry, ...change })) }));
        if (change.archived !== undefined) onNotice(change.archived ? `Conversation avec ${conversation.friend.name} archivée.` : `Conversation avec ${conversation.friend.name} remise dans la liste.`);
      })
      .catch((reason) => onNotice(String(reason)));

  /** Plus ami : sans message, sa conversation disparaît de la liste, sinon elle reste en lecture seule. */
  const unfriended = (conversation: Conversation, notice: string) => {
    const { uuid } = conversation.friend;
    updateInbox((current) => ({
      ...current,
      conversations: conversation.last
        ? updateConversation(current.conversations, uuid, (entry) => ({ ...entry, isFriend: false, canWrite: false }))
        : current.conversations.filter((entry) => entry.friend.uuid !== uuid),
    }));
    onChanged?.();
    onNotice(notice);
    void refreshInbox();
  };

  const removeFriend = (conversation: Conversation) => {
    const { uuid, name } = conversation.friend;
    setConfirm({
      title: `Retirer ${name} de tes amis ?`,
      description: "Vous ne pourrez plus vous écrire. Votre conversation reste lisible, et tu pourras lui renvoyer une demande plus tard.",
      confirm: "Retirer",
      onConfirm: () =>
        void services
          .removeFriend(uuid)
          .then(() => unfriended(conversation, `${name} ne fait plus partie de tes amis.`))
          .catch((reason) => onNotice(String(reason))),
    });
  };

  const block = (conversation: Conversation) => {
    const { uuid, name } = conversation.friend;
    setConfirm(
      blockConfirmation(name, conversation.isFriend, () =>
        void services
          .blockPlayer(uuid)
          .then(() => unfriended(conversation, `${name} est bloqué.`))
          .catch((reason) => onNotice(String(reason))),
      ),
    );
  };

  const actions = (conversation: Conversation): FriendMenuActions => ({
    muted: conversation.muted,
    onState: (change) => void setState(conversation, change),
    onRemoveFriend: conversation.isFriend ? () => removeFriend(conversation) : undefined,
    onBlock: () => block(conversation),
  });

  return { actions, removeFriend, block, ask: setConfirm, dialog: <ConfirmDialog ask={confirm} onClose={() => setConfirm(null)} /> };
}
