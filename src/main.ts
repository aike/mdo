import { redo, selectAll, undo } from "@codemirror/commands";
import { findNext, findPrevious, gotoLine, openSearchPanel } from "@codemirror/search";
import { EditorView } from "@codemirror/view";
import { getVersion } from "@tauri-apps/api/app";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { PhysicalPosition } from "@tauri-apps/api/dpi";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { ask, message, open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Editor, Mode } from "./editor";
import { findHeading } from "./livePreview";
import { MenuItem, Menus } from "./menu";
import { closeModal, h, isModalOpen, showModal } from "./modal";
import { DEFAULT_EOL, formatAccel, IS_MAC, IS_WIN } from "./platform";
import licenseText from "../LICENSE?raw";
import iconUrl from "../src-tauri/icons/128x128.png";

type Eol = "LF" | "CRLF" | "CR";
type Theme = "light" | "dark";
interface LoadedFile { text: string; encoding: string; bom: boolean; eol: Eol; hadErrors: boolean }
interface Settings { theme: Theme | null }
interface LaunchInfo { path: string | null; cascade: boolean }

const APP = "mdo";
const win = getCurrentWindow();
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const doc = {
  path: null as string | null,
  encoding: "UTF-8",
  bom: false,
  eol: DEFAULT_EOL as Eol,
  /** Content as last loaded/saved (for dirty detection) */
  savedText: "",
  /** Content last seen on disk (for external change detection) */
  diskText: "",
  textDirty: false,
  /** Only encoding / line endings changed */
  metaDirty: false,
};
let preferSource = false;
let themeSetting: Theme | null = null;
let zoom = 1;
let saving = false;

// ---------------------------------------------------------------- path utils

const MD_RE = /\.(md|markdown|mdown|mkdn|mkd|mdx)$/i;
const TEXT_RE = /\.(md|markdown|mdown|mkdn|mkd|mdx|txt|text|log|csv|tsv|json|ya?ml|toml|ini|cfg|conf|xml|html?|css|js|ts|rs|py|sh|ps1|bat|cmd)$/i;
const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const dirName = (p: string) => p.replace(/[\\/][^\\/]*$/, "");
const isAbsolute = (p: string) =>
  IS_WIN ? /^[a-zA-Z]:[\\/]/.test(p) || /^[\\/]{2}/.test(p) : p.startsWith("/");

function normalizePath(p: string): string {
  const unc = IS_WIN && /^[\\/]{2}/.test(p);
  const out: string[] = [];
  for (const part of p.split(IS_WIN ? /[\\/]+/ : /\/+/)) {
    if (part === "" || part === ".") continue;
    if (part === "..") (IS_WIN ? out.length > 1 : out.length > 0) && out.pop();
    else out.push(part);
  }
  if (!IS_WIN) return "/" + out.join("/");
  return (unc ? "\\\\" : "") + out.join("\\");
}

function resolveLocal(href: string): string | null {
  let p = href;
  try { p = decodeURI(p); } catch { /* keep as is */ }
  p = p.replace(/[?#].*$/, "");
  // file:///C:/x (Windows) / file:///Users/x (macOS)
  if (/^file:\/\/\//i.test(p)) p = IS_WIN ? p.slice(8) : p.slice(7);
  if (!p) return null;
  if (!isAbsolute(p)) {
    if (!doc.path) return null;
    p = dirName(doc.path) + (IS_WIN ? "\\" : "/") + p;
  }
  return normalizePath(p);
}

// SVG は <img> として読み込むのでスクリプトや外部リソースは実行・取得されない
const IMAGE_RE = /\.(jpe?g|png|gif|webp|svg|bmp)$/i;

/**
 * 画像（Markdown の ![]() と HTML の <img>）の src を表示用 URL に解決する。安全と表示速度のため、
 * 開いているファイルと同じフォルダかその配下にある jpg / png / gif / webp / svg / bmp の相対パスだけを許可する。
 * 外部 URL（開いたことが相手に伝わる）や UNC パス（Windows の認証情報が送られる）は読み込まない。
 */
function resolveImage(src: string): string | null {
  if (!doc.path) return null;
  let p = src.trim();
  try { p = decodeURI(p); } catch { return null; }
  p = p.replace(/[?#].*$/, "");
  // スキーム付き（http:, file:, data: など）・絶対パス・ドライブ指定は不可
  if (!p || /^[a-z][a-z0-9+.-]*:/i.test(p) || /^[\\/]/.test(p)) return null;
  if (!IMAGE_RE.test(p)) return null;
  const sep = IS_WIN ? "\\" : "/";
  let base = normalizePath(dirName(doc.path) || sep);
  if (!base.endsWith(sep)) base += sep;
  const full = normalizePath(base + p);
  const inside = IS_WIN ? full.toLowerCase().startsWith(base.toLowerCase()) : full.startsWith(base);
  return inside ? convertFileSrc(full) : null;
}

const modeFor = (path: string | null): Mode =>
  // ファイル指定なし（New Window / exe を直接起動）は常に Source モード
  !path ? "md-source" : !MD_RE.test(path) ? "text" : preferSource ? "md-source" : "md-live";
const isDirty = () => doc.textDirty || doc.metaDirty;
const displayName = () => (doc.path ? fileName(doc.path) : "Untitled");

// ---------------------------------------------------------------- editor

const editor = new Editor({
  parent: $("editor"),
  host: {
    resolveImage,
    openLink: (href) => void openLink(href),
  },
  onUpdate(u) {
    if (u.docChanged) {
      if (!doc.textDirty) {
        doc.textDirty = true;
        updateChrome();
      }
      scheduleDirtyCheck();
    }
    if (u.docChanged || u.selectionSet) updatePosition();
  },
});
const view: EditorView = editor.view;

let dirtyTimer = 0;
function scheduleDirtyCheck() {
  clearTimeout(dirtyTimer);
  dirtyTimer = window.setTimeout(() => {
    const dirty = editor.text !== doc.savedText;
    if (dirty !== doc.textDirty) {
      doc.textDirty = dirty;
      updateChrome();
    }
  }, 250);
}

async function openLink(href: string) {
  if (href.startsWith("#")) {
    const pos = findHeading(view.state, href.slice(1));
    if (pos !== null) view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: "start", yMargin: 20 }) });
    return;
  }
  if (/^(https?|mailto):/i.test(href)) {
    await openUrl(href);
    return;
  }
  const p = resolveLocal(href);
  if (p && TEXT_RE.test(p)) {
    await invoke("open_new_instance", { path: p });
  } else {
    setStatus(`Cannot open link: ${href}`, "warn");
  }
}

// ---------------------------------------------------------------- chrome (toolbar / status)

let statusTimer = 0;
function setStatus(text: string, kind: "info" | "warn" | "error" = "info", timeout = 5000) {
  const el = $("st-message");
  el.textContent = text;
  el.className = "message " + kind;
  clearTimeout(statusTimer);
  if (timeout) statusTimer = window.setTimeout(() => (el.textContent = ""), timeout);
}

function encodingLabel(enc = doc.encoding, bom = doc.bom) {
  if (enc.startsWith("UTF-16")) return `UTF-16 ${enc.slice(6)}` + (bom ? "" : " (no BOM)");
  return enc + (bom ? " with BOM" : "");
}

function updateChrome() {
  const name = displayName();
  const dirty = isDirty();
  void win.setTitle(`${dirty ? "● " : ""}${name} - ${APP}`);
  $("filename-text").textContent = name;
  $("filename").title = doc.path ?? "";
  $("dirty-dot").hidden = !dirty;

  const md = editor.currentMode !== "text";
  $("mode-switch").hidden = !md;
  $("btn-preview").classList.toggle("active", editor.currentMode === "md-live");
  $("btn-source").classList.toggle("active", editor.currentMode === "md-source");
  $("st-lang").textContent = md ? "Markdown" : "Plain Text";
  $("st-encoding").textContent = encodingLabel();
  $("st-eol").textContent = doc.eol;
  $("st-wrap").textContent = editor.wrapping ? "Wrap: On" : "Wrap: Off";
  const zb = $("st-zoom");
  zb.hidden = Math.abs(zoom - 1) < 0.001;
  zb.textContent = `${Math.round(zoom * 100)}%`;
  $("btn-theme").title = `Switch to ${isDarkTheme() ? "Light" : "Dark"} Theme (${formatAccel("Ctrl+Shift+L")})`;
  const ro = $("btn-readonly");
  ro.classList.toggle("active", editor.readOnly);
  ro.setAttribute("aria-pressed", String(editor.readOnly));
  ro.title = editor.readOnly ? "Read only — click to allow editing" : "Editable — click to make read only";
  $("readonly-label").textContent = editor.readOnly ? "Read Only" : "Editable";
  updatePosition();
}

function updatePosition() {
  const { state } = view;
  const sel = state.selection.main;
  const line = state.doc.lineAt(sel.head);
  let text = `Ln ${line.number}, Col ${sel.head - line.from + 1}`;
  const selected = state.selection.ranges.reduce((n, r) => n + r.to - r.from, 0);
  if (selected) text += ` (${selected} selected)`;
  $("st-pos").textContent = text;
}

// ---------------------------------------------------------------- file operations

async function readFile(path: string, encoding?: string) {
  return invoke<LoadedFile>("read_text_file", { path, encoding: encoding ?? null });
}

/** Load a file into this window */
async function loadPath(path: string, encoding?: string, keepPosition = false): Promise<boolean> {
  let f: LoadedFile;
  let exists = true;
  try {
    f = await readFile(path, encoding);
  } catch (e) {
    if (e !== "NOT_FOUND") {
      await message(`Could not open the file.\n${path}\n\n${e}`, { title: APP, kind: "error" });
      return false;
    }
    exists = false;
    f = { text: "", encoding: "UTF-8", bom: false, eol: DEFAULT_EOL, hadErrors: false };
    setStatus("New file (it will be created when you save)", "info", 0);
  }
  Object.assign(doc, {
    path,
    encoding: f.encoding,
    bom: f.bom,
    eol: f.eol,
    savedText: f.text,
    diskText: f.text,
    textDirty: false,
    metaDirty: false,
  });
  const mode = modeFor(path);
  editor.load(f.text, mode, mode !== "text", keepPosition);
  // 既存ファイルを開いたときは Read Only、存在しないパス（新規作成）は Editable。
  // 再読み込み（keepPosition）では現在の状態を保つ
  if (!keepPosition) editor.setReadOnly(exists);
  if (f.hadErrors) {
    setStatus(`Some bytes could not be decoded as ${f.encoding}. Try Edit > Encoding > Reopen with Encoding.`, "warn", 0);
  }
  invoke("watch_file", { path }).catch((e) => setStatus(`Could not watch the file: ${e}`, "warn"));
  if (exists && !keepPosition) addRecent(path);
  updateChrome();
  return true;
}

// ---------------------------------------------------------------- open recent

/** 最近開いたファイル（新しい順）。全インスタンスで共有し、変更は recent-changed で届く */
let recentFiles: string[] = [];

function addRecent(path: string) {
  invoke<string[]>("add_recent", { path }).then((l) => (recentFiles = l)).catch(() => {});
}

async function openRecent(path: string) {
  if (!(await invoke<boolean>("file_exists", { path }).catch(() => false))) {
    await message(`The file could not be found and will be removed from the list.\n${path}`, { title: APP, kind: "warning" });
    recentFiles = await invoke<string[]>("remove_recent", { path }).catch(() => recentFiles.filter((p) => p !== path));
    return;
  }
  await openSmart(path);
}

/** 長いフォルダパスは中央を省略する */
function shortDir(path: string, max = 48): string {
  const d = dirName(path);
  return d.length <= max ? d : d.slice(0, 18) + "…" + d.slice(d.length - (max - 19));
}

function recentMenu(): MenuItem[] {
  if (!recentFiles.length) return [{ label: "No Recent Files", disabled: true }];
  return [
    ...recentFiles.map((p): MenuItem => ({
      label: `${fileName(p)}  —  ${shortDir(p)}`,
      action: () => void openRecent(p),
    })),
    "separator",
    {
      label: "Clear Recent Files",
      action: () => {
        recentFiles = [];
        invoke("clear_recent").catch(() => {});
      },
    },
  ];
}

/** Reuse this window if it is empty, otherwise open in a new instance */
async function openSmart(path: string) {
  // 同じファイルを開いているウィンドウがあれば、それを前面に出すだけ
  if (await invoke<boolean>("focus_existing", { path }).catch(() => false)) return;
  const reusable = !doc.path && !isDirty() && view.state.doc.length === 0;
  if (reusable) await loadPath(path);
  else await invoke("open_new_instance", { path });
}

const newWindow = () => void invoke("open_new_instance", { path: null });

async function openFiles() {
  const picked = await openDialog({
    multiple: true,
    filters: [{ name: "All Files", extensions: ["*"] }],
  });
  for (const p of picked ?? []) await openSmart(p);
}

async function save(saveAs = false): Promise<boolean> {
  if (editor.readOnly && !saveAs) {
    setStatus("Read Only mode: Save is disabled (use Save As to save a copy)", "warn");
    return false;
  }
  let path = doc.path;
  if (!path || saveAs) {
    path = await saveDialog({
      defaultPath: doc.path ?? (editor.currentMode === "md-live" ? "Untitled.md" : "Untitled.txt"),
      filters: [{ name: "All Files", extensions: ["*"] }],
    });
    if (!path) return false;
  }
  const text = editor.text;
  saving = true;
  try {
    for (;;) {
      try {
        await invoke("write_text_file", { path, text, encoding: doc.encoding, bom: doc.bom, eol: doc.eol });
        break;
      } catch (e) {
        if (e === "UNMAPPABLE") {
          const ok = await ask(
            `The document contains characters that cannot be represented in ${doc.encoding}.\nSave as UTF-8 instead?`,
            { title: APP, kind: "warning", okLabel: "Save as UTF-8", cancelLabel: "Cancel" },
          );
          if (!ok) return false;
          doc.encoding = "UTF-8";
          doc.bom = false;
          continue;
        }
        await message(`Could not save the file.\n${path}\n\n${e}`, { title: APP, kind: "error" });
        return false;
      }
    }
  } finally {
    window.setTimeout(() => (saving = false), 600);
  }
  const pathChanged = path !== doc.path;
  Object.assign(doc, { path, savedText: text, diskText: text, metaDirty: false });
  doc.textDirty = editor.text !== text;
  if (pathChanged) {
    const mode = modeFor(path);
    if ((mode === "text") !== (editor.currentMode === "text")) editor.setMode(mode);
    editor.refreshHost();
    invoke("watch_file", { path }).catch(() => {});
    addRecent(path);
  }
  setStatus("Saved");
  updateChrome();
  return true;
}

/** Ask before discarding unsaved changes. Returns true to continue. */
async function confirmDiscard(): Promise<boolean> {
  if (!isDirty()) return true;
  return ask("You have unsaved changes. Discard them and continue?", {
    title: APP,
    kind: "warning",
    okLabel: "Discard",
    cancelLabel: "Cancel",
  });
}

async function reloadFromDisk(encoding?: string) {
  if (!doc.path) return;
  if (!(await confirmDiscard())) return;
  await loadPath(doc.path, encoding, true);
}

// External change detection
let changeTimer = 0;
let checking = false;
async function checkExternalChange() {
  if (!doc.path || checking || saving) return;
  checking = true;
  try {
    let f: LoadedFile;
    try {
      f = await readFile(doc.path, doc.encoding);
    } catch (e) {
      if (e === "NOT_FOUND") setStatus("The file has been deleted or moved", "warn", 0);
      return;
    }
    if (f.text === doc.diskText) return;
    doc.diskText = f.text;
    if (!isDirty()) {
      await loadPath(doc.path, doc.encoding, true);
      setStatus("Reloaded because the file was changed outside mdo");
      return;
    }
    const ok = await ask(
      "This file has been changed by another program.\nReload it? (Your unsaved changes will be lost.)",
      { title: APP, kind: "warning", okLabel: "Reload", cancelLabel: "Keep Editing" },
    );
    if (ok) await loadPath(doc.path, doc.encoding, true);
  } finally {
    checking = false;
  }
}

// ---------------------------------------------------------------- edit commands

function selectedText() {
  const { state } = view;
  return state.selection.ranges.map((r) => state.sliceDoc(r.from, r.to)).join(state.lineBreak);
}

async function copy() {
  const text = selectedText();
  if (text) await writeText(text);
}

async function cut() {
  if (editor.readOnly) return;
  const text = selectedText();
  if (!text) return;
  await writeText(text);
  view.dispatch({ ...view.state.replaceSelection(""), userEvent: "delete.cut", scrollIntoView: true });
}

async function paste() {
  if (editor.readOnly) return;
  const text = await readText().catch(() => "");
  if (!text) return;
  view.dispatch({ ...view.state.replaceSelection(text), userEvent: "input.paste", scrollIntoView: true });
}

function openReplace() {
  openSearchPanel(view);
  requestAnimationFrame(() => view.dom.querySelector<HTMLInputElement>(".cm-search input[name=replace]")?.focus());
}

// ---------------------------------------------------------------- view settings

const systemTheme = (): Theme => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
const isDarkTheme = () => document.documentElement.dataset.theme === "dark";

function applyTheme(setting: Theme | null) {
  themeSetting = setting;
  document.documentElement.dataset.theme = setting ?? systemTheme();
  win.setTheme(setting).catch(() => {});
  updateChrome();
}

async function toggleTheme() {
  const next: Theme = isDarkTheme() ? "light" : "dark";
  applyTheme(next);
  // Other instances pick this up through the settings file
  await invoke("set_theme", { theme: next }).catch((e) => setStatus(`Could not save settings: ${e}`, "error"));
}

function setZoom(z: number) {
  zoom = Math.min(3, Math.max(0.5, Math.round(z * 10) / 10));
  document.documentElement.style.setProperty("--zoom", String(zoom));
  view.requestMeasure();
  updateChrome();
}

function setMdMode(mode: Mode) {
  if (editor.currentMode === "text") return;
  preferSource = mode === "md-source";
  editor.setMode(mode);
  updateChrome();
  view.focus();
}

const toggleMdMode = () => setMdMode(editor.currentMode === "md-live" ? "md-source" : "md-live");

function toggleReadOnly() {
  editor.setReadOnly(!editor.readOnly);
  updateChrome();
  view.focus();
}

function toggleWrap() {
  editor.setWrap(!editor.wrapping);
  updateChrome();
}

function setEol(eol: Eol) {
  if (doc.eol === eol) return;
  doc.eol = eol;
  doc.metaDirty = true;
  updateChrome();
}

function setSaveEncoding(enc: string, bom: boolean) {
  if (doc.encoding === enc && doc.bom === bom) return;
  doc.encoding = enc;
  doc.bom = bom;
  doc.metaDirty = true;
  updateChrome();
}

// ---------------------------------------------------------------- menus

const SAVE_ENCODINGS = [
  { enc: "UTF-8", bom: false },
  { enc: "UTF-8", bom: true },
  { enc: "Shift_JIS", bom: false },
  { enc: "EUC-JP", bom: false },
  { enc: "ISO-2022-JP", bom: false },
  { enc: "UTF-16LE", bom: true },
  { enc: "UTF-16BE", bom: true },
];
const REOPEN_ENCODINGS = ["UTF-8", "Shift_JIS", "EUC-JP", "ISO-2022-JP", "UTF-16LE", "UTF-16BE"];

const reopenItems = (): MenuItem[] =>
  REOPEN_ENCODINGS.map((enc) => ({
    label: encodingLabel(enc, true).replace(/ with BOM$/, ""),
    disabled: !doc.path,
    action: () => void reloadFromDisk(enc),
  }));

const saveEncodingItems = (): MenuItem[] =>
  SAVE_ENCODINGS.map((e) => ({
    label: encodingLabel(e.enc, e.bom),
    checked: doc.encoding === e.enc && doc.bom === e.bom,
    action: () => setSaveEncoding(e.enc, e.bom),
  }));

const eolItems = (): MenuItem[] => [
  { label: "CRLF (Windows)", checked: doc.eol === "CRLF", action: () => setEol("CRLF") },
  { label: "LF (Unix)", checked: doc.eol === "LF", action: () => setEol("LF") },
];

const SHORTCUTS: [string, [string, string][]][] = [
  ["File", [
    ["Ctrl+N", "New Window"],
    ["Ctrl+O", "Open"],
    ["Ctrl+S", "Save"],
    ["Ctrl+Shift+S", "Save As"],
    ["F5", "Reload from Disk"],
    ["Ctrl+W", "Close Window"],
  ]],
  ["Edit", [
    ["Ctrl+F", "Find"],
    [IS_MAC ? "Ctrl+Alt+F" : "Ctrl+H", "Replace"],
    ["F3 / Shift+F3", "Find Next / Previous"],
    ["Ctrl+G", "Go to Line"],
  ]],
  ["View", [
    ["Ctrl+E", "Toggle Preview / Source"],
    ["Alt+Z", "Toggle Word Wrap"],
    ["Ctrl+= / Ctrl+- / Ctrl+0", "Zoom In / Out / Reset"],
    ["Ctrl+Shift+L", "Toggle Dark Theme"],
  ]],
  ["Menus", [["Alt+F / E / V / H", "Open File / Edit / View / Help"]]],
];

function showShortcuts() {
  const body = h("div");
  const table = h("table", "shortcuts");
  for (const [section, rows] of SHORTCUTS) {
    const tr = h("tr");
    const th = h("th", undefined, section);
    th.setAttribute("colspan", "2");
    tr.appendChild(th);
    table.appendChild(tr);
    for (const [keys, desc] of rows) {
      const row = h("tr");
      const k = h("td");
      formatAccel(keys).split(" / ").forEach((key, i) => {
        if (i) k.append(" / ");
        k.appendChild(h("kbd", undefined, key));
      });
      row.append(k, h("td", undefined, desc));
      table.appendChild(row);
    }
  }
  body.append(
    table,
    h("div", "shortcuts-note", `In the preview, click a link to open it (${IS_MAC ? "⌘" : "Ctrl+"}click on lines showing the source). Click a table to edit its source.`),
  );
  void showModal("Keyboard Shortcuts", body, { wide: true }).then(() => view.focus());
}

async function showAbout() {
  const version = await getVersion().catch(() => "");
  const body = h("div");
  const head = h("div", "about-head");
  const icon = document.createElement("img");
  icon.src = iconUrl;
  icon.alt = "";
  const names = h("div");
  names.append(h("div", "about-name", "mdo"), h("div", "about-version", `Version ${version}`));
  head.append(icon, names);
  const copyright = licenseText.match(/^Copyright .*$/m)?.[0] ?? "";
  body.append(
    head,
    h("div", undefined, "A simple text viewer you can also edit."),
    h("div", "about-copy", copyright),
  );
  await showModal("About mdo", body);
  view.focus();
}

const menus = new Menus(
  $("menubar"),
  [
    {
      label: "File",
      mnemonic: "f",
      items: () => [
        { label: "New Window", accel: "Ctrl+N", action: newWindow },
        { label: "Open...", accel: "Ctrl+O", action: () => void openFiles() },
        { label: "Open Recent", submenu: recentMenu() },
        "separator",
        { label: "Save", accel: "Ctrl+S", disabled: editor.readOnly, action: () => void save() },
        { label: "Save As...", accel: "Ctrl+Shift+S", action: () => void save(true) },
        "separator",
        { label: "Reload from Disk", accel: "F5", disabled: !doc.path, action: () => void reloadFromDisk(doc.encoding) },
        "separator",
        { label: "Close Window", accel: "Ctrl+W", action: () => void win.close() },
      ],
    },
    {
      label: "Edit",
      mnemonic: "e",
      items: () => {
        const hasSel = view.state.selection.ranges.some((r) => !r.empty);
        return [
          { label: "Undo", accel: "Ctrl+Z", disabled: editor.readOnly, action: () => undo(view) },
          { label: "Redo", accel: IS_MAC ? "Ctrl+Shift+Z" : "Ctrl+Y", disabled: editor.readOnly, action: () => redo(view) },
          "separator",
          { label: "Cut", accel: "Ctrl+X", disabled: !hasSel || editor.readOnly, action: () => void cut() },
          { label: "Copy", accel: "Ctrl+C", disabled: !hasSel, action: () => void copy() },
          { label: "Paste", accel: "Ctrl+V", disabled: editor.readOnly, action: () => void paste() },
          "separator",
          { label: "Select All", accel: "Ctrl+A", action: () => selectAll(view) },
          "separator",
          { label: "Find...", accel: "Ctrl+F", action: () => openSearchPanel(view) },
          { label: "Replace...", accel: IS_MAC ? "Ctrl+Alt+F" : "Ctrl+H", disabled: editor.readOnly, action: openReplace },
          { label: "Find Next", accel: "F3", action: () => findNext(view) },
          { label: "Find Previous", accel: "Shift+F3", action: () => findPrevious(view) },
          { label: "Go to Line...", accel: "Ctrl+G", action: () => gotoLine(view) },
          "separator",
          {
            label: "Encoding",
            submenu: [
              { label: "Reopen with Encoding", submenu: reopenItems() },
              { label: "Save with Encoding", submenu: saveEncodingItems() },
              "separator",
              { label: "Line Endings", submenu: eolItems() },
            ],
          },
        ];
      },
    },
    {
      label: "View",
      mnemonic: "v",
      items: () => {
        const text = editor.currentMode === "text";
        return [
          { label: "Preview", accel: "Ctrl+E", checked: editor.currentMode === "md-live", disabled: text, action: () => setMdMode("md-live") },
          { label: "Source", accel: "Ctrl+E", checked: editor.currentMode === "md-source", disabled: text, action: () => setMdMode("md-source") },
          "separator",
          { label: "Read Only", checked: editor.readOnly, action: toggleReadOnly },
          "separator",
          { label: "Word Wrap", accel: "Alt+Z", checked: editor.wrapping, action: toggleWrap },
          "separator",
          { label: "Zoom In", accel: "Ctrl+=", action: () => setZoom(zoom + 0.1) },
          { label: "Zoom Out", accel: "Ctrl+-", action: () => setZoom(zoom - 0.1) },
          { label: "Reset Zoom", accel: "Ctrl+0", action: () => setZoom(1) },
          "separator",
          { label: "Dark Theme", accel: "Ctrl+Shift+L", checked: isDarkTheme(), action: () => void toggleTheme() },
        ];
      },
    },
    {
      label: "Help",
      mnemonic: "h",
      items: () => [
        { label: "Keyboard Shortcuts", action: showShortcuts },
        "separator",
        { label: "About mdo", action: () => void showAbout() },
      ],
    },
  ],
  () => view.focus(),
);

// ---------------------------------------------------------------- events

function bindUi() {
  $("btn-preview").addEventListener("click", () => setMdMode("md-live"));
  $("btn-source").addEventListener("click", () => setMdMode("md-source"));
  $("btn-theme").addEventListener("click", () => void toggleTheme());
  $("btn-readonly").addEventListener("click", toggleReadOnly);
  // ツールチップのショートカット表記を OS に合わせる
  $("btn-preview").title = `Live Preview (${formatAccel("Ctrl+E")})`;
  $("btn-source").title = `Source (${formatAccel("Ctrl+E")})`;
  $("st-zoom").title = `Reset Zoom (${formatAccel("Ctrl+0")})`;
  $("st-wrap").title = `Toggle Word Wrap (${formatAccel("Alt+Z")})`;
  $("st-wrap").addEventListener("click", toggleWrap);
  $("st-zoom").addEventListener("click", () => setZoom(1));
  $("st-eol").addEventListener("click", (e) => menus.popup(eolItems(), e.currentTarget as HTMLElement));
  $("st-encoding").addEventListener("click", (e) =>
    menus.popup(
      [...saveEncodingItems(), "separator", { label: "Reopen with Encoding", submenu: reopenItems() }],
      e.currentTarget as HTMLElement,
    ),
  );
  // Toolbar / status bar buttons should not steal focus from the editor
  for (const b of document.querySelectorAll<HTMLButtonElement>("#toolbar button, #status button")) {
    b.addEventListener("mousedown", (e) => e.preventDefault());
  }

  window.addEventListener(
    "keydown",
    (e) => {
      document.body.classList.toggle("show-mnemonics", e.key === "Alt");
      if (isModalOpen()) {
        // ダイアログ表示中は閉じる操作と Tab 以外を無効にする
        if (e.key === "Escape" || e.key === "Enter") {
          e.preventDefault();
          closeModal();
        } else if (e.key !== "Tab" && !((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c")) {
          e.preventDefault();
        }
        e.stopPropagation();
        return;
      }
      if (menus.isOpen) {
        if (menus.handleKey(e)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      // Alt(Option) 併用時、macOS では e.key が特殊文字（Option+Z → Ω）になるため物理キーで判定
      const code = e.code.startsWith("Key") ? e.code.slice(3).toLowerCase() : k;
      let handled = true;
      if (e.altKey && !mod && !e.shiftKey && menus.matchMnemonic(code) >= 0) menus.openTop(menus.matchMnemonic(code), true);
      else if (mod && e.altKey && code === "f") openReplace(); // macOS: ⌥⌘F
      else if (mod && k === "s") void save(e.shiftKey);
      else if (mod && !e.shiftKey && k === "o") void openFiles();
      else if (mod && !e.shiftKey && k === "n") newWindow();
      else if (mod && !e.shiftKey && k === "w") void win.close();
      else if (mod && e.shiftKey && k === "l") void toggleTheme();
      else if (mod && !e.shiftKey && k === "e") toggleMdMode();
      else if (mod && !e.shiftKey && k === "f") openSearchPanel(view);
      else if (mod && !e.shiftKey && k === "h" && !IS_MAC) openReplace(); // macOS の ⌘H はアプリを隠す
      else if (mod && !e.shiftKey && k === "g") gotoLine(view);
      else if (mod && (k === "=" || k === "+" || k === ";")) setZoom(zoom + 0.1);
      else if (mod && k === "-") setZoom(zoom - 0.1);
      else if (mod && k === "0") setZoom(1);
      else if (e.altKey && !mod && code === "z") toggleWrap();
      else if (e.key === "F5") void reloadFromDisk(doc.encoding);
      // Disable WebView default shortcuts (reload, print, etc.)
      else if (mod && ["r", "p", "j", "u"].includes(k)) {}
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  window.addEventListener("keyup", () => document.body.classList.remove("show-mnemonics"));

  window.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
    },
    { passive: false },
  );

  // No WebView default context menu (Back, Reload, ...) outside the editor
  document.addEventListener("contextmenu", (e) => {
    if (!(e.target as Element).closest(".cm-content, input, textarea")) e.preventDefault();
  });

  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (themeSetting === null) applyTheme(null);
  });
}

async function bindTauri() {
  await listen<Settings>("settings-changed", (e) => {
    if (e.payload.theme !== themeSetting) applyTheme(e.payload.theme);
  });
  await listen<string[]>("recent-changed", (e) => (recentFiles = e.payload));
  await listen("file-changed", () => {
    clearTimeout(changeTimer);
    changeTimer = window.setTimeout(() => void checkExternalChange(), 300);
  });
  // macOS: Finder の「このアプリケーションで開く」等（Rust 側 RunEvent::Opened から届く）
  await listen<string[]>("open-files", async (e) => {
    for (const p of e.payload) await openSmart(p);
  });
  for (const p of await invoke<string[]>("take_pending_opens")) await openSmart(p);
  await getCurrentWebview().onDragDropEvent(async (e) => {
    if (e.payload.type !== "drop") return;
    for (const p of e.payload.paths) await openSmart(p);
  });
  await win.onCloseRequested(async (e) => {
    // Read Only モードでは変更があっても保存確認をしない
    if (!isDirty() || editor.readOnly) return;
    const r = await message(`Do you want to save the changes to ${displayName()}?`, {
      title: APP,
      kind: "warning",
      buttons: { yes: "Save", no: "Don't Save", cancel: "Cancel" },
    });
    if (r === "Save" || r === "Yes") {
      if (!(await save())) e.preventDefault();
    } else if (!(r === "Don't Save" || r === "No")) {
      e.preventDefault();
    }
  });
}

async function init() {
  bindUi();
  const settings = await invoke<Settings>("get_settings").catch((): Settings => ({ theme: null }));
  applyTheme(settings.theme);
  recentFiles = await invoke<string[]>("get_recent").catch(() => []);
  const launch = await invoke<LaunchInfo>("launch_info");
  if (launch.path) await loadPath(launch.path);
  else {
    editor.load("", modeFor(null), true);
    editor.setReadOnly(false); // Untitled は常に Editable
    updateChrome();
  }
  await bindTauri();
  if (launch.cascade) {
    const pos = await win.outerPosition();
    await win.setPosition(new PhysicalPosition(pos.x + 32, pos.y + 32)).catch(() => {});
  }
}

init()
  .catch((e) => {
    console.error(e);
    setStatus(`Initialization error: ${e}`, "error", 0);
  })
  .finally(async () => {
    await win.show();
    await win.setFocus();
    view.focus();
  });
