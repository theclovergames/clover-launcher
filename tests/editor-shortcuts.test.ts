import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

const { window } = new JSDOM("<body></body>", { pretendToBeVisual: true });
// jsdom ne calcule pas la géométrie des lignes quand CodeMirror déplace le curseur.
Object.assign(window.Range.prototype, { getClientRects: () => [], getBoundingClientRect: () => new window.DOMRect() });
Object.assign(globalThis, { window, document: window.document, MutationObserver: window.MutationObserver, Window: window.Window });
Object.defineProperty(globalThis, "navigator", { value: { platform: "Win32", userAgent: "test" }, configurable: true });

const { EditorView } = await import("@codemirror/view");
const { serverEditor } = await import("../src/lib/editor-shortcuts.ts");

function editor(t: test.TestContext, doc: string) {
  let saved = "";
  let help = false;
  const view = new EditorView({
    doc, parent: document.body,
    extensions: serverEditor({
      onSave: () => { saved = view.state.sliceDoc(); },
      onShortcuts: () => { help = true; },
    }),
  });
  t.after(() => view.destroy());
  view.focus();
  function press(keys: string, target: Element = view.contentDOM) {
    const parts = keys.split("+");
    const key = parts.pop()!;
    const event = new window.KeyboardEvent("keydown", {
      key: parts.includes("Shift") && key.length === 1 ? key.toUpperCase() : key, ctrlKey: parts.includes("Ctrl"), shiftKey: parts.includes("Shift"), altKey: parts.includes("Alt"),
      keyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0, bubbles: true, cancelable: true,
    });
    target.dispatchEvent(event);
    assert.ok(event.defaultPrevented, keys);
  }
  return { view, press, text: () => view.state.sliceDoc(), saved: () => saved, help: () => help };
}

test("les raccourcis de lignes conservent le retrait et restent annulables", (t) => {
  const { view, press, text, saved } = editor(t, "a:\n  b: 1");
  view.dispatch({ selection: { anchor: 6 } });
  press("Ctrl+Shift+Enter");
  assert.equal(text(), "a:\n  \n  b: 1");
  assert.equal(view.state.selection.main.head, 5);
  press("Ctrl+z");
  assert.equal(text(), "a:\n  b: 1");
  press("Shift+Alt+ArrowDown");
  assert.equal(text(), "a:\n  b: 1\n  b: 1");
  press("Ctrl+Shift+k");
  assert.equal(text(), "a:\n  b: 1");
  press("Ctrl+s");
  assert.equal(saved(), text());
});

test("sélection multiple depuis un mot, une sélection ou plusieurs curseurs", (t) => {
  const { view, press } = editor(t, "jeu jeux jeu jeu");
  press("Ctrl+F2");
  assert.deepEqual(view.state.selection.ranges.map(r => r.from), [0, 9, 13]);
  view.dispatch({ selection: { anchor: 0, head: 3 } });
  press("Ctrl+d");
  press("Ctrl+Shift+l");
  assert.deepEqual(view.state.selection.ranges.map(r => r.from), [0, 4, 9, 13]);
  view.dispatch({ selection: { anchor: 1 } });
  press("Ctrl+l");
  assert.equal(view.state.selection.main.to, view.state.doc.length);
});

test("un curseur par ligne sélectionnée, sans inclure la ligne suivante", (t) => {
  const { view, press } = editor(t, "motd\nport\nmonde");
  press("Ctrl+l");
  assert.equal(view.state.selection.main.to, 5);
  press("Ctrl+l");
  assert.equal(view.state.selection.main.to, 10);
  press("Alt+Shift+i");
  assert.deepEqual(view.state.selection.ranges.map(r => r.head), [4, 9]);
});

test("les séquences de touches ne déclenchent pas une sauvegarde et le renvoi visuel ne modifie pas le texte", (t) => {
  const { view, press, saved, help, text } = editor(t, "motd=Bonjour  ");
  press("Ctrl+k");
  press("Ctrl+s");
  assert.equal(help(), true);
  assert.equal(saved(), "");
  press("Alt+z");
  assert.ok(view.contentDOM.classList.contains("cm-lineWrapping"));
  assert.equal(text(), "motd=Bonjour  ");
  press("Ctrl+k");
  press("Ctrl+x");
  assert.equal(text(), "motd=Bonjour");
});

test("atteindre une ligne et rechercher/remplacer utilisent des champs distincts en français", (t) => {
  const { view, press } = editor(t, "a\nb");
  press("Ctrl+g");
  assert.ok(view.dom.querySelector('input[name="line"]'));
  assert.match(view.dom.textContent!, /Aller à la ligne/);
  const other = editor(t, "test");
  other.press("Ctrl+f");
  const search = other.view.dom.querySelector('input[aria-label="Rechercher"]')!;
  assert.ok(search);
  (search as HTMLInputElement).focus();
  other.press("Ctrl+h", search);
  assert.ok(document.activeElement === other.view.dom.querySelector('input[aria-label="Remplacer"]'));
});
