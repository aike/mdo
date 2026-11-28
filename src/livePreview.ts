// Markdown ライブプレビュー（Obsidian 方式）
// - 元テキストは一切書き換えず、Decoration だけで見た目を整える
// - カーソル（選択範囲）がある行だけ Markdown 記法をそのまま表示する
import { syntaxTree } from "@codemirror/language";
import { EditorState, Extension, Facet, Range, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, WidgetType } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { renderInline, splitRow } from "./inline";

export interface PreviewHost {
  /** 画像の src を表示用 URL に解決する */
  resolveSrc(src: string): string;
  /** リンクを開く */
  openLink(href: string): void;
}

export const previewHost = Facet.define<PreviewHost, PreviewHost>({
  combine: (v) => v[0] ?? { resolveSrc: (s) => s, openLink: () => {} },
});

/** ユーザーがカーソル操作/編集を一度でもしたか。開いた直後は全行をレンダリング表示する */
const interacted = StateField.define<boolean>({
  create: () => false,
  update: (v, tr) =>
    v ||
    ["select", "input", "delete", "undo", "redo", "move"].some((e) => tr.isUserEvent(e)),
});

type Span = { from: number; to: number };

/** 記法を表示する範囲（選択範囲を含む行全体） */
function revealSpans(state: EditorState): Span[] {
  // 読み取り専用では常にレンダリング表示のまま
  if (state.readOnly || !state.field(interacted, false)) return [];
  return state.selection.ranges.map((r) => ({
    from: state.doc.lineAt(r.from).from,
    to: state.doc.lineAt(r.to).to,
  }));
}

const touches = (spans: Span[], from: number, to: number) =>
  spans.some((s) => from <= s.to && s.from <= to);

// ---------------------------------------------------------------- widgets

class BulletWidget extends WidgetType {
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-md-bullet";
    el.textContent = "•";
    return el;
  }
  eq() {
    return true;
  }
}

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  eq(o: CheckboxWidget) {
    return o.checked === this.checked;
  }
  toDOM(view: EditorView) {
    const el = document.createElement("input");
    el.type = "checkbox";
    el.className = "cm-md-checkbox";
    el.checked = this.checked;
    el.addEventListener("mousedown", (e) => e.preventDefault());
    el.addEventListener("click", (e) => {
      e.preventDefault();
      if (view.state.readOnly) return;
      const pos = view.posAtDOM(el);
      const ch = view.state.sliceDoc(pos + 1, pos + 2);
      if (ch !== " " && ch !== "x" && ch !== "X") return;
      view.dispatch({ changes: { from: pos + 1, to: pos + 2, insert: ch === " " ? "x" : " " } });
    });
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

class HrWidget extends WidgetType {
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-md-hr";
    return el;
  }
  eq() {
    return true;
  }
}

class CodeLangWidget extends WidgetType {
  constructor(readonly lang: string) {
    super();
  }
  eq(o: CodeLangWidget) {
    return o.lang === this.lang;
  }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-md-codelang";
    el.textContent = this.lang;
    return el;
  }
}

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
    readonly url: string,
    readonly after: boolean,
  ) {
    super();
  }
  eq(o: ImageWidget) {
    return o.url === this.url && o.alt === this.alt && o.after === this.after;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("span");
    wrap.className = "cm-md-image" + (this.after ? " cm-md-image-after" : "");
    const img = document.createElement("img");
    img.alt = this.alt;
    img.title = this.alt || this.src;
    img.addEventListener("load", () => view.requestMeasure());
    img.addEventListener("error", () => {
      wrap.classList.add("broken");
      wrap.textContent = `🖼 ${this.alt || this.src}`;
      view.requestMeasure();
    });
    img.src = this.url;
    wrap.appendChild(img);
    return wrap;
  }
}

class TableWidget extends WidgetType {
  constructor(readonly source: string) {
    super();
  }
  eq(o: TableWidget) {
    return o.source === this.source;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-md-table-wrap";
    const lines = this.source.split("\n");
    const aligns = splitRow(lines[1] ?? "").map((c) => {
      const l = c.startsWith(":"), r = c.endsWith(":");
      return l && r ? "center" : r ? "right" : l ? "left" : "";
    });
    const cell = (tag: "th" | "td", text: string, i: number) => {
      const align = aligns[i] ? ` style="text-align:${aligns[i]}"` : "";
      return `<${tag}${align}>${renderInline(text)}</${tag}>`;
    };
    const head = splitRow(lines[0]);
    let html = `<table class="cm-md-table"><thead><tr>${head.map((c, i) => cell("th", c, i)).join("")}</tr></thead><tbody>`;
    for (const line of lines.slice(2)) {
      const cells = splitRow(line);
      html += `<tr>${head.map((_, i) => cell("td", cells[i] ?? "", i)).join("")}</tr>`;
    }
    wrap.innerHTML = html + "</tbody></table>";
    wrap.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const link = (e.target as HTMLElement).closest("[data-href]");
      if (link) {
        view.state.facet(previewHost).openLink(link.getAttribute("data-href")!);
        return;
      }
      // クリックで表のソース編集に入る（読み取り専用では何もしない）
      if (view.state.readOnly) return;
      view.dispatch({ selection: { anchor: view.posAtDOM(wrap) }, userEvent: "select.pointer" });
      view.focus();
    });
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

// ---------------------------------------------------------------- inline / line decorations

const hide = Decoration.replace({});
const LINKISH = new Set(["Link", "Image", "Autolink", "LinkReference"]);

function buildInline(view: EditorView): DecorationSet {
  const { state } = view;
  const { doc } = state;
  const spans = revealSpans(state);
  const host = state.facet(previewHost);
  const out: Range<Decoration>[] = [];

  const lineClass = (pos: number, cls: string) =>
    out.push(Decoration.line({ class: cls }).range(doc.lineAt(pos).from));
  const eachLine = (from: number, to: number, cls: (n: number, first: boolean, last: boolean) => string) => {
    const first = doc.lineAt(from).number, last = doc.lineAt(to).number;
    for (let n = first; n <= last; n++) {
      out.push(Decoration.line({ class: cls(n, n === first, n === last) }).range(doc.line(n).from));
    }
  };
  const hideRange = (from: number, to: number) => {
    if (to > from) out.push(hide.range(from, to));
  };
  const mark = (from: number, to: number, cls: string, attrs?: Record<string, string>) => {
    if (to > from) out.push(Decoration.mark({ class: cls, attributes: attrs }).range(from, to));
  };
  const spaceAfter = (pos: number) => (doc.sliceString(pos, pos + 1) === " " ? 1 : 0);
  const hideChildren = (node: SyntaxNode, name: string) => {
    for (let c = node.firstChild; c; c = c.nextSibling) if (c.name === name) hideRange(c.from, c.to);
  };

  const { from, to } = view.viewport;
  syntaxTree(state).iterate({
    from,
    to,
    enter: (ref) => {
      const name = ref.name;
      const node = ref.node;
      const active = touches(spans, ref.from, ref.to);

      const atx = /^ATXHeading(\d)$/.exec(name);
      if (atx) {
        const level = Number(atx[1]);
        lineClass(ref.from, `cm-md-h${level}` + (level <= 2 ? ` cm-md-h${level}-rule` : ""));
        if (!active) {
          for (let c = node.firstChild; c; c = c.nextSibling) {
            if (c.name !== "HeaderMark") continue;
            if (c === node.firstChild) hideRange(c.from, c.to + spaceAfter(c.to));
            else hideRange(doc.sliceString(c.from - 1, c.from) === " " ? c.from - 1 : c.from, c.to);
          }
        }
        return true;
      }
      const setext = /^SetextHeading(\d)$/.exec(name);
      if (setext) {
        const level = Number(setext[1]);
        lineClass(ref.from, `cm-md-h${level} cm-md-h${level}-rule`);
        if (!active) hideChildren(node, "HeaderMark");
        return true;
      }

      switch (name) {
        case "Emphasis":
        case "StrongEmphasis":
          if (!active) hideChildren(node, "EmphasisMark");
          return true;
        case "Strikethrough":
          mark(ref.from, ref.to, "cm-md-strike");
          if (!active) hideChildren(node, "StrikethroughMark");
          return true;
        case "InlineCode": {
          const marks = node.getChildren("CodeMark");
          if (!active && marks.length >= 2) {
            hideRange(marks[0].from, marks[0].to);
            hideRange(marks[marks.length - 1].from, marks[marks.length - 1].to);
            mark(marks[0].to, marks[marks.length - 1].from, "cm-md-inline-code");
          } else {
            mark(ref.from, ref.to, "cm-md-inline-code");
          }
          return false;
        }
        case "Escape":
          if (!active) hideRange(ref.from, ref.from + 1);
          return false;
        case "Link": {
          const marks = node.getChildren("LinkMark");
          const url = node.getChild("URL");
          const href = url ? doc.sliceString(url.from, url.to).replace(/^<|>$/g, "") : "";
          const attrs = href ? { "data-href": href } : undefined;
          if (!active && marks.length >= 2) {
            hideRange(marks[0].from, marks[0].to);
            hideRange(marks[1].from, ref.to);
            mark(marks[0].to, marks[1].from, "cm-md-link", attrs);
          } else if (attrs) {
            mark(ref.from, ref.to, "cm-md-link-src", attrs);
          }
          return true;
        }
        case "Image": {
          const marks = node.getChildren("LinkMark");
          const url = node.getChild("URL");
          if (!url || marks.length < 2) return false;
          const src = doc.sliceString(url.from, url.to).replace(/^<|>$/g, "");
          const alt = doc.sliceString(marks[0].to, marks[1].from);
          const resolved = host.resolveSrc(src);
          if (!active) {
            out.push(Decoration.replace({ widget: new ImageWidget(src, alt, resolved, false) }).range(ref.from, ref.to));
          } else {
            out.push(Decoration.widget({ widget: new ImageWidget(src, alt, resolved, true), side: 1 }).range(ref.to));
          }
          return false;
        }
        case "Autolink": {
          const url = node.getChild("URL");
          if (!active) hideChildren(node, "LinkMark");
          if (url) mark(url.from, url.to, active ? "cm-md-link-src" : "cm-md-link", { "data-href": doc.sliceString(url.from, url.to) });
          return false;
        }
        case "URL": {
          if (node.parent && LINKISH.has(node.parent.name)) return false;
          let href = doc.sliceString(ref.from, ref.to);
          if (/^www\./i.test(href)) href = "https://" + href;
          mark(ref.from, ref.to, "cm-md-link", { "data-href": href });
          return false;
        }
        case "Blockquote":
          eachLine(ref.from, ref.to, () => "cm-md-quote");
          return true;
        case "QuoteMark":
          if (!active) hideRange(ref.from, ref.to + spaceAfter(ref.to));
          return false;
        case "ListMark": {
          if (active) return false;
          const item = node.parent;
          const list = item?.parent;
          if (item?.getChild("Task")) {
            hideRange(ref.from, ref.to + spaceAfter(ref.to));
          } else if (list?.name === "BulletList") {
            out.push(Decoration.replace({ widget: new BulletWidget() }).range(ref.from, ref.to));
          } else {
            mark(ref.from, ref.to, "cm-md-ordered");
          }
          return false;
        }
        case "TaskMarker": {
          const checked = /x/i.test(doc.sliceString(ref.from, ref.to));
          const task = node.parent!;
          if (checked) lineClass(ref.from, "cm-md-task-done");
          mark(ref.to, task.to, "cm-md-task-text");
          if (!active) out.push(Decoration.replace({ widget: new CheckboxWidget(checked) }).range(ref.from, ref.to));
          return false;
        }
        case "FencedCode": {
          const first = doc.lineAt(ref.from), last = doc.lineAt(ref.to);
          eachLine(ref.from, ref.to, (_n, f, l) =>
            "cm-md-codeblock" + (f ? " cm-md-codeblock-begin" : "") + (l ? " cm-md-codeblock-end" : ""));
          if (!active) {
            const info = node.getChild("CodeInfo");
            const lang = info ? doc.sliceString(info.from, info.to) : "";
            out.push(Decoration.replace({ widget: new CodeLangWidget(lang) }).range(first.from, first.to));
            if (last.number > first.number && /^\s*(`{3,}|~{3,})\s*$/.test(last.text)) {
              hideRange(last.from, last.to);
              lineClass(last.from, "cm-md-fence-hidden");
            }
          }
          return false;
        }
        case "CodeBlock":
          eachLine(ref.from, ref.to, (_n, f, l) =>
            "cm-md-codeblock" + (f ? " cm-md-codeblock-begin" : "") + (l ? " cm-md-codeblock-end" : ""));
          return false;
        case "HorizontalRule":
          if (!active) out.push(Decoration.replace({ widget: new HrWidget() }).range(ref.from, ref.to));
          return false;
        case "Table":
          // トップレベルの表は tableField がブロック描画する。それ以外（引用内など）はソース表示
          if (active || node.parent?.name !== "Document") eachLine(ref.from, ref.to, () => "cm-md-table-src");
          return false;
      }
      return true;
    },
  });
  return Decoration.set(out, true);
}

const inlinePlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildInline(view);
    }
    update(u: ViewUpdate) {
      if (
        u.docChanged ||
        u.viewportChanged ||
        u.selectionSet ||
        syntaxTree(u.state) !== syntaxTree(u.startState) ||
        u.state.field(interacted, false) !== u.startState.field(interacted, false) ||
        u.state.readOnly !== u.startState.readOnly ||
        u.state.facet(previewHost) !== u.startState.facet(previewHost)
      ) {
        this.decorations = buildInline(u.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);

// ---------------------------------------------------------------- tables (block widgets)

function buildTables(state: EditorState): DecorationSet {
  const spans = revealSpans(state);
  const { doc } = state;
  const out: Range<Decoration>[] = [];
  syntaxTree(state).iterate({
    enter: (ref) => {
      if (ref.name === "Document") return true;
      if (ref.name === "Table" && !touches(spans, ref.from, ref.to)) {
        const from = doc.lineAt(ref.from).from, to = doc.lineAt(ref.to).to;
        out.push(
          Decoration.replace({ widget: new TableWidget(doc.sliceString(from, to)), block: true }).range(from, to),
        );
      }
      return false;
    },
  });
  return Decoration.set(out);
}

const tableField = StateField.define<DecorationSet>({
  create: buildTables,
  update(deco, tr) {
    if (
      tr.docChanged ||
      tr.selection ||
      syntaxTree(tr.state) !== syntaxTree(tr.startState) ||
      tr.state.field(interacted, false) !== tr.startState.field(interacted, false) ||
      tr.state.readOnly !== tr.startState.readOnly
    ) {
      return buildTables(tr.state);
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ---------------------------------------------------------------- link clicks

const linkClicks = EditorView.domEventHandlers({
  mousedown(e, view) {
    if (e.button !== 0) return false;
    const el = (e.target as HTMLElement).closest("[data-href]");
    if (!el) return false;
    // レンダリング済みリンクはクリックで、ソース表示中は Ctrl+クリックで開く
    if (el.classList.contains("cm-md-link") || e.ctrlKey || e.metaKey) {
      e.preventDefault();
      view.state.facet(previewHost).openLink(el.getAttribute("data-href")!);
      return true;
    }
    return false;
  },
});

export function livePreview(): Extension {
  return [interacted, inlinePlugin, tableField, linkClicks];
}

// ---------------------------------------------------------------- anchors

export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

/** `#見出し` 形式のアンカーに対応する見出し位置 */
export function findHeading(state: EditorState, anchor: string): number | null {
  const target = slugify(decodeURIComponent(anchor));
  let found: number | null = null;
  syntaxTree(state).iterate({
    enter: (ref) => {
      if (found !== null) return false;
      if (/^(ATX|Setext)Heading\d$/.test(ref.name)) {
        let text = state.doc.sliceString(ref.from, ref.to).split("\n")[0];
        text = text.replace(/^\s*#+\s*/, "").replace(/\s+#+\s*$/, "");
        if (slugify(text) === target) found = ref.from;
        return false;
      }
      return ref.name === "Document";
    },
  });
  return found;
}
