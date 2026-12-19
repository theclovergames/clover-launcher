import { json } from "@codemirror/lang-json";
import { yaml } from "@codemirror/lang-yaml";
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { javascript } from "@codemirror/legacy-modes/mode/javascript";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { useEffect, useRef } from "react";

import { serverEditor } from "@/lib/editor-shortcuts";
import type { EditorLanguage } from "@/lib/servers";

const LANGUAGES: Record<EditorLanguage, () => Extension> = {
  properties: () => StreamLanguage.define({ ...properties, languageData: { commentTokens: { line: "#" } } }),
  yaml: () => yaml(),
  json: () => json(),
  toml: () => StreamLanguage.define(toml),
  shell: () => StreamLanguage.define(shell),
  batch: () => StreamLanguage.define({ ...shell, languageData: { commentTokens: { line: "REM" } } }),
  javascript: () => StreamLanguage.define(javascript),
  plain: () => [],
};

/** Couleurs du launcher (variables CSS) : l'éditeur suit la couleur principale choisie. */
const theme = EditorView.theme(
  {
    "&": { height: "100%", backgroundColor: "var(--sunken)", color: "var(--foreground)", fontSize: "13px" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", lineHeight: "1.55" },
    ".cm-content": { caretColor: "var(--primary)" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--primary)" },
    ".cm-gutters": { backgroundColor: "var(--sunken)", color: "var(--muted-foreground)", border: "none", borderRight: "1px solid var(--border)" },
    ".cm-activeLine": { backgroundColor: "rgb(255 255 255 / 0.03)" },
    ".cm-activeLineGutter": { backgroundColor: "rgb(255 255 255 / 0.05)", color: "var(--foreground)" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection": { backgroundColor: "color-mix(in srgb, var(--primary) 30%, transparent)" },
    ".cm-selectionMatch": { backgroundColor: "color-mix(in srgb, var(--accent) 22%, transparent)" },
    ".cm-searchMatch": { backgroundColor: "color-mix(in srgb, var(--accent) 35%, transparent)" },
    ".cm-panels": { backgroundColor: "var(--card)", color: "var(--foreground)" },
    ".cm-panels.cm-panels-top": { borderBottom: "1px solid var(--border)" },
    ".cm-textfield": { backgroundColor: "var(--sunken)", border: "1px solid var(--border)", color: "var(--foreground)" },
    ".cm-button": { backgroundImage: "none", backgroundColor: "var(--secondary)", border: "1px solid var(--border)", color: "var(--foreground)" },
    ".cm-foldPlaceholder": { backgroundColor: "var(--secondary)", border: "none", color: "var(--muted-foreground)" },
  },
  { dark: true },
);

const highlight = HighlightStyle.define([
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: "var(--muted-foreground)", fontStyle: "italic" },
  { tag: [tags.propertyName, tags.definition(tags.propertyName), tags.definition(tags.variableName), tags.attributeName], color: "var(--primary)" },
  { tag: [tags.keyword, tags.bool, tags.null, tags.atom], color: "#d98bd6" },
  { tag: [tags.string, tags.special(tags.string), tags.quote], color: "#e8c07a" },
  { tag: [tags.number, tags.integer, tags.float], color: "#f0a167" },
  { tag: [tags.heading, tags.labelName, tags.typeName], color: "var(--accent)", fontWeight: "600" },
  { tag: [tags.operator, tags.punctuation, tags.separator], color: "#b5ad9e" },
  { tag: tags.invalid, color: "var(--error)" },
]);

/**
 * Éditeur de code (CodeMirror) : numéros de ligne, coloration, recherche (Ctrl/Cmd+F), annulation,
 * repli des blocs. Ctrl/Cmd+S appelle `onSave`. Les fins de ligne Windows (CRLF) sont conservées.
 */
export function TextEditor({ initial, language, onChange, onSave, onShortcuts }: {
  initial: string;
  language: EditorLanguage;
  onChange: (text: string) => void;
  onSave: () => void;
  onShortcuts: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onChange, onSave, onShortcuts });
  callbacks.current = { onChange, onSave, onShortcuts };

  useEffect(() => {
    const separator = initial.includes("\r\n") ? "\r\n" : "\n";
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          serverEditor({
            onSave: () => callbacks.current.onSave(),
            onShortcuts: () => callbacks.current.onShortcuts(),
          }),
          theme,
          EditorView.contentAttributes.of({ "aria-label": "Contenu du fichier", "aria-description": "Échap puis Tab pour quitter l’éditeur." }),
          syntaxHighlighting(highlight),
          LANGUAGES[language](),
          EditorView.updateListener.of(({ docChanged, state }) => {
            if (docChanged) callbacks.current.onChange(state.doc.sliceString(0, state.doc.length, separator));
          }),
        ],
      }),
    });
    view.focus();
    return () => view.destroy();
  }, [initial, language]);

  return <div ref={host} className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border" />;
}
