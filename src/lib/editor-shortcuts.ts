import {
  addCursorAbove, addCursorBelow, copyLineDown, copyLineUp, deleteTrailingWhitespace, indentWithTab,
  lineComment, lineUncomment, toggleBlockComment, toggleTabFocusMode,
} from "@codemirror/commands";
import { foldAll, toggleFold, unfoldAll } from "@codemirror/language";
import { gotoLine, openSearchPanel, SearchQuery, selectMatches } from "@codemirror/search";
import { Compartment, EditorSelection, EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap, type Command, type KeyBinding } from "@codemirror/view";
import { basicSetup } from "codemirror";

const phrases = EditorState.phrases.of({
  "Go to line": "Aller à la ligne", go: "Aller", Find: "Rechercher", Replace: "Remplacer",
  next: "Suivant", previous: "Précédent", all: "Tout sélectionner", close: "Fermer",
  "match case": "Respecter la casse", regexp: "Expression régulière", "by word": "Mot entier",
  replace: "Remplacer", "replace all": "Tout remplacer", "current match": "Résultat actuel",
  "on line": "à la ligne", "replaced match on line $": "Occurrence remplacée à la ligne $",
  "replaced $ matches": "$ occurrences remplacées", "Fold line": "Replier la ligne",
  "Unfold line": "Déplier la ligne", "Selection deleted": "Sélection supprimée",
});

const insertLineAbove: Command = ({ state, dispatch }) => {
  if (state.readOnly) return false;
  const lines = [...new Set(state.selection.ranges.map(range => state.doc.lineAt(range.from).from))];
  const changes = state.changes(lines.map(from => {
    const indent = state.doc.lineAt(from).text.match(/^[ \t]*/)?.[0] ?? "";
    return { from, insert: indent + state.lineBreak };
  }));
  const cursors = lines.map(from => EditorSelection.cursor(changes.mapPos(from, 1) - 1));
  const main = lines.indexOf(state.doc.lineAt(state.selection.main.from).from);
  dispatch(state.update({ changes, selection: EditorSelection.create(cursors, main), scrollIntoView: true, userEvent: "input" }));
  return true;
};

const expandLines: Command = ({ state, dispatch }) => {
  const { doc, selection } = state;
  const ranges = selection.ranges.map(range => {
    const start = doc.lineAt(range.from).from;
    const last = doc.lineAt(range.to);
    // Un nouvel appui étend la sélection d'une ligne entière.
    const end = range.from !== start && range.to === last.from ? range.to : Math.min(last.to + 1, doc.length);
    return EditorSelection.range(start, end);
  });
  dispatch(state.update({ selection: EditorSelection.create(ranges, selection.mainIndex), scrollIntoView: true, userEvent: "select" }));
  return true;
};

const cursorsAtLineEnds: Command = ({ state, dispatch }) => {
  const ends = new Set<number>();
  for (const range of state.selection.ranges) {
    const first = state.doc.lineAt(range.from);
    const last = state.doc.lineAt(range.to);
    const end = !range.empty && range.to === last.from ? last.number - 1 : last.number;
    for (let n = first.number; n <= end; n++) ends.add(Math.min(range.to, state.doc.line(n).to));
  }
  const ranges = Array.from(ends, pos => EditorSelection.cursor(pos));
  dispatch(state.update({ selection: EditorSelection.create(ranges, ranges.length - 1), userEvent: "select" }));
  return true;
};

function selectOccurrences(view: EditorView, wholeWord = false) {
  const { state } = view;
  const main = state.selection.main;
  const range = wholeWord || main.empty ? state.wordAt(main.head) : main;
  if (!range) return false;
  const search = state.sliceDoc(range.from, range.to);
  const query = new SearchQuery({ search, wholeWord: wholeWord || main.empty, literal: true, caseSensitive: true });
  const cursor = query.getCursor(state);
  const ranges = [];
  let active = 0;
  for (let hit = cursor.next(); !hit.done; hit = cursor.next()) {
    // Même plafond que la sélection multiple de la barre de recherche.
    if (ranges.length === 1000) return false;
    const { from, to } = hit.value;
    if (from === range.from) active = ranges.length;
    ranges.push(EditorSelection.range(from, to));
  }
  if (!ranges.length) return false;
  view.dispatch({ selection: EditorSelection.create(ranges, active), userEvent: "select" });
  return true;
}

const openReplace: Command = (view) => {
  openSearchPanel(view);
  const input = view.dom.querySelector<HTMLInputElement>('.cm-search input[name="replace"]');
  input?.focus();
  input?.select();
  return true;
};

/** Complète les raccourcis de base de CodeMirror, uniquement dans le fichier actif. */
export function serverEditor({ onSave, onShortcuts }: { onSave: () => void; onShortcuts: () => void }): Extension {
  const mac = /Mac/.test(navigator.platform);
  const wrapping = new Compartment();
  const toggleWrap: Command = (view) => {
    const enabled = wrapping.get(view.state) === EditorView.lineWrapping;
    view.dispatch({ effects: wrapping.reconfigure(enabled ? [] : EditorView.lineWrapping) });
    return true;
  };
  const bindings: KeyBinding[] = [
    { key: "Mod-s", scope: "editor search-panel", run: () => { onSave(); return true; } },
    { key: "Mod-k Mod-s", run: () => { onShortcuts(); return true; } },
    { key: "Mod-l", run: expandLines },
    { key: "Mod-Shift-Enter", run: insertLineAbove },
    { key: "Mod-Shift-l", run: selectOccurrences, preventDefault: true },
    { key: "Mod-F2", run: view => selectOccurrences(view, true), preventDefault: true },
    { key: "Shift-Alt-i", run: cursorsAtLineEnds },
    { linux: "Ctrl-Shift-Alt-ArrowUp", run: copyLineUp },
    { linux: "Ctrl-Shift-Alt-ArrowDown", run: copyLineDown },
    { linux: "Shift-Alt-ArrowUp", run: addCursorAbove },
    { linux: "Shift-Alt-ArrowDown", run: addCursorBelow },
    { key: "Ctrl-g", run: gotoLine },
    { key: "Ctrl-h", mac: "Cmd-Alt-f", scope: "editor search-panel", run: openReplace },
    { key: "Alt-Enter", scope: "search-panel", run: view => { if (selectMatches(view)) view.focus(); return true; } },
    { key: "Mod-k Mod-c", run: lineComment },
    { key: "Mod-k Mod-u", run: lineUncomment },
    { key: "Mod-k Mod-x", run: deleteTrailingWhitespace },
    { key: "Mod-k Mod-l", run: toggleFold },
    { key: "Mod-k Mod-0", run: foldAll },
    { key: "Mod-k Mod-j", run: unfoldAll },
    { key: "Shift-Alt-a", linux: "Ctrl-Shift-a", run: toggleBlockComment },
    { key: "Alt-z", run: toggleWrap },
    { mac: "Ctrl-Shift-m", run: toggleTabFocusMode },
    // Laisser Échap fermer la recherche ou réduire la sélection, même avant une sortie par Tab.
    { key: "Escape", run: view => { view.setTabFocusMode(2000); return false; } },
    indentWithTab,
  ];
  return [
    keymap.of(bindings),
    EditorView.clickAddsSelectionRange.of(event => event.altKey || (mac ? event.metaKey : event.ctrlKey)),
    // Sur Mac, Option peut produire un symbole à la place de la lettre du raccourci.
    mac ? EditorView.domEventHandlers({
      keydown(event, view) {
        if (!event.altKey || event.metaKey || event.ctrlKey || event.isComposing || event.key.length !== 1) return false;
        if (event.keyCode === 90 && !event.shiftKey) return toggleWrap(view);
        if (event.keyCode === 73 && event.shiftKey) return cursorsAtLineEnds(view);
        if (event.keyCode === 65 && event.shiftKey) return toggleBlockComment(view);
        return false;
      },
    }) : [],
    basicSetup, wrapping.of([]), phrases,
  ];
}
