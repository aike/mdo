import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState, Extension } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  crosshairCursor,
  ViewUpdate,
} from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { livePreview, PreviewHost, previewHost } from "./livePreview";

export type Mode = "text" | "md-live" | "md-source";

// 色はすべて CSS 変数経由 → テーマ切替は data-theme 属性の変更だけで済む
const highlight = HighlightStyle.define([
  { tag: t.heading, fontWeight: "bold", color: "var(--hl-heading)" },
  { tag: t.strong, fontWeight: "bold" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.link, color: "var(--accent)" },
  { tag: t.url, color: "var(--hl-mark)" },
  { tag: t.quote, color: "var(--muted)" },
  { tag: [t.processingInstruction, t.contentSeparator], color: "var(--hl-mark)" },
  { tag: t.monospace, color: "var(--hl-string)" },
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword, t.moduleKeyword], color: "var(--hl-keyword)" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "var(--hl-string)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--hl-number)" },
  { tag: [t.comment, t.lineComment, t.blockComment], color: "var(--hl-comment)", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--hl-function)" },
  { tag: [t.typeName, t.className, t.namespace], color: "var(--hl-type)" },
  { tag: [t.tagName, t.angleBracket], color: "var(--hl-tag)" },
  { tag: [t.attributeName, t.propertyName], color: "var(--hl-attr)" },
  { tag: [t.definition(t.variableName), t.variableName], color: "var(--hl-variable)" },
  { tag: t.invalid, color: "#e5534b" },
]);

const md = markdown({ base: markdownLanguage, codeLanguages: languages });

function modeExtensions(mode: Mode): Extension {
  switch (mode) {
    case "md-live":
      return [md, livePreview(), EditorView.editorAttributes.of({ class: "mode-live" })];
    case "md-source":
      return [md, lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), EditorView.editorAttributes.of({ class: "mode-source" })];
    case "text":
      return [lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), EditorView.editorAttributes.of({ class: "mode-text" })];
  }
}

/** 読み取り専用: 編集不可（選択・コピー・検索は可）、キャレットは CSS で非表示 */
const readOnlyExtensions = (readOnly: boolean): Extension =>
  readOnly ? [EditorState.readOnly.of(true), EditorView.editorAttributes.of({ class: "cm-readonly" })] : [];

export interface EditorOptions {
  parent: HTMLElement;
  host: PreviewHost;
  onUpdate: (u: ViewUpdate) => void;
}

export class Editor {
  readonly view: EditorView;
  private mode = new Compartment();
  private wrap = new Compartment();
  private hostComp = new Compartment();
  private readOnlyComp = new Compartment();
  private opts: EditorOptions;
  currentMode: Mode = "md-live";
  wrapping = true;
  readOnly = false;

  constructor(opts: EditorOptions) {
    this.opts = opts;
    this.view = new EditorView({ parent: opts.parent, state: this.createState("", "md-live", true) });
  }

  private createState(text: string, mode: Mode, wrap: boolean): EditorState {
    return EditorState.create({
      doc: text,
      extensions: [
        history(),
        drawSelection(),
        highlightSpecialChars(),
        EditorState.allowMultipleSelections.of(true),
        rectangularSelection(),
        crosshairCursor(),
        indentOnInput(),
        bracketMatching(),
        highlightSelectionMatches(),
        search({ top: true }),
        syntaxHighlighting(highlight),
        keymap.of([...defaultKeymap, ...searchKeymap, ...historyKeymap, indentWithTab]),
        this.hostComp.of(previewHost.of(this.opts.host)),
        this.mode.of(modeExtensions(mode)),
        this.wrap.of(wrap ? EditorView.lineWrapping : []),
        this.readOnlyComp.of(readOnlyExtensions(this.readOnly)),
        EditorView.updateListener.of(this.opts.onUpdate),
      ],
    });
  }

  /** 新しい文書を読み込む（undo 履歴もリセット） */
  load(text: string, mode: Mode, wrap: boolean, keepPosition = false) {
    const prevHead = this.view.state.selection.main.head;
    const prevScroll = this.view.scrollDOM.scrollTop;
    this.currentMode = mode;
    this.wrapping = wrap;
    this.view.setState(this.createState(text, mode, wrap));
    if (keepPosition) {
      const head = Math.min(prevHead, text.length);
      this.view.dispatch({ selection: { anchor: head } });
      requestAnimationFrame(() => (this.view.scrollDOM.scrollTop = prevScroll));
    }
  }

  setMode(mode: Mode) {
    if (mode === this.currentMode) return;
    // 表示位置を保つため、モード切替前に画面上端の文書位置を覚えておく
    const top = this.view.lineBlockAtHeight(
      this.view.scrollDOM.getBoundingClientRect().top - this.view.documentTop,
    ).from;
    this.currentMode = mode;
    this.view.dispatch({
      effects: [this.mode.reconfigure(modeExtensions(mode)), EditorView.scrollIntoView(top, { y: "start" })],
    });
  }

  setReadOnly(readOnly: boolean) {
    this.readOnly = readOnly;
    this.view.dispatch({ effects: this.readOnlyComp.reconfigure(readOnlyExtensions(readOnly)) });
  }

  setWrap(wrap: boolean) {
    this.wrapping = wrap;
    this.view.dispatch({ effects: this.wrap.reconfigure(wrap ? EditorView.lineWrapping : []) });
  }

  /** 画像の相対パス解決基準などが変わったとき */
  refreshHost() {
    this.view.dispatch({ effects: this.hostComp.reconfigure(previewHost.of({ ...this.opts.host })) });
  }

  get text() {
    return this.view.state.doc.toString();
  }
}
