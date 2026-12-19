import { useRef } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { EditorLanguage } from "@/lib/servers";

const mac = /Mac/.test(navigator.platform);
const linux = /Linux|X11/.test(navigator.platform);
const mod = mac ? "⌘" : "Ctrl+";
const shift = mac ? "⇧" : "Maj+";
const alt = mac ? "⌥" : "Alt+";
const shiftedMod = mac ? "⇧⌘" : "Ctrl+Maj+";

export const saveKeys = mod + "S";
export const helpKeys = mod + "K puis " + saveKeys;

function Group({ title, rows }: { title: string; rows: string[][] }) {
  return (
    <section>
      <h3 className="mb-1 font-bold text-primary">{title}</h3>
      <dl className="divide-y divide-border">
        {rows.map(([action, keys]) => (
          <div key={action} className="flex items-center justify-between gap-2 py-1">
            <dt>{action}</dt>
            <dd><kbd className="whitespace-nowrap rounded border border-border bg-sunken px-1.5 py-0.5 font-sans text-xs font-semibold">{keys}</kbd></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function EditorShortcuts({ open, onOpenChange, language }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  language: EditorLanguage;
}) {
  const previous = useRef<HTMLElement | null>(null);
  const comments = language !== "json" && language !== "plain";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto p-5 sm:max-w-3xl"
        onOpenAutoFocus={() => { previous.current = document.activeElement as HTMLElement; }}
        onCloseAutoFocus={(event) => { event.preventDefault(); previous.current?.focus(); }}
      >
        <DialogHeader>
          <DialogTitle>Raccourcis de l’éditeur</DialogTitle>
          <DialogDescription>Appuie sur Échap puis Tab pour quitter la zone de texte.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 text-[13px] sm:grid-cols-2 sm:gap-x-8">
          <Group title="Lignes" rows={[
            ["Sélectionner la ligne", mod + "L"],
            ["Déplacer", alt + "↑ / ↓"],
            ["Dupliquer", (linux ? "Ctrl+" : "") + shift + alt + "↑ / ↓"],
            ["Supprimer", shiftedMod + "K"],
            ["Insérer au-dessus", shiftedMod + "Entrée"],
            ["Insérer en dessous", mod + "Entrée"],
            ["Indenter / désindenter", "Tab / " + shift + "Tab"],
            ...(comments ? [
              ["Commenter / décommenter", mod + "/"],
              ["Ajouter un commentaire", mod + "K puis " + mod + "C"],
              ["Retirer un commentaire", mod + "K puis " + mod + "U"],
            ] : []),
          ]} />
          <Group title="Recherche et sélection" rows={[
            ["Rechercher", mod + "F"],
            ["Remplacer", mac ? "⌥⌘F" : "Ctrl+H"],
            ["Suivant / précédent", mac ? "⌘G / ⇧⌘G" : "F3 / Maj+F3"],
            ["Aller à la ligne", "Ctrl+G"],
            ["Ajouter l’occurrence suivante", mod + "D"],
            ["Occurrences de la sélection", shiftedMod + "L"],
            ["Occurrences du mot actif", mod + "F2"],
            ["Ajouter un curseur", (linux ? shift + alt : mod + alt) + "↑ / ↓"],
            ["Curseur à chaque fin de ligne", shift + alt + "I"],
            ["Ajouter un curseur au clic", alt + "clic"],
          ]} />
          <Group title="Fichier" rows={[
            ["Enregistrer", saveKeys],
            ["Annuler / rétablir", mac ? "⌘Z / ⇧⌘Z" : "Ctrl+Z / Ctrl+Y"],
            ["Nettoyer les fins de ligne", mod + "K puis " + mod + "X"],
            ["Afficher cette aide", helpKeys],
          ]} />
          <Group title="Affichage" rows={[
            ["Retour à la ligne visuel", alt + "Z"],
            ["Replier / déplier le bloc", mod + "K puis " + mod + "L"],
            ["Tout replier", mod + "K puis " + mod + "0"],
            ["Tout déplier", mod + "K puis " + mod + "J"],
          ]} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
