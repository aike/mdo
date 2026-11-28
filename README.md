# mdv

**English** | [日本語](README.ja.md)

A simple text viewer you can also edit — for Windows.

mdv opens one file per window. There are no tabs and no folder explorer: each file you open gets its own lightweight window. Markdown files are shown as a rendered preview that you can edit in place.

## Features

- **Markdown live preview editing** — headings, emphasis, links, lists, task lists, quotes, code blocks (syntax highlighted), tables and images are rendered inline. Only the line under the cursor shows its Markdown syntax, so you can edit while staying in the preview. The source text is never rewritten.
- **Preview / Source toggle** — switch to plain Markdown source with line numbers at any time (`Ctrl+E`).
- **One window per file** — opening another file starts a new instance.
- **Dark / Light theme** — one click (or `Ctrl+Shift+L`). The choice is saved and applied to every open window immediately.
- **Japanese encodings** — auto-detects UTF-8 (with/without BOM), Shift_JIS, EUC-JP, ISO-2022-JP and UTF-16, and saves back in the original encoding and line endings.
- **Standard editing** — undo/redo, find & replace, go to line, word wrap, zoom.
- **External change detection** — reloads automatically when the file is changed by another program (asks first if you have unsaved changes).
- **Small and fast** — about 4 MB, built with Tauri.

## Install

Download one of the following from the [latest release](https://github.com/aike/mdv/releases/latest) (or build it yourself, see below):

| File | Description |
|---|---|
| `mdv.exe` | Portable executable. Put it anywhere and run. |
| `mdv_x.y.z_x64-setup.exe` | Installer. Registers mdv in "Open with" for `.md` / `.txt`. |

Requires the Microsoft Edge WebView2 Runtime, which is preinstalled on Windows 11.

## Usage

```
mdv.exe [file]
```

You can also drag and drop files onto the window, or associate `.md` files with mdv in Explorer.

### Keyboard shortcuts

| Key | Action |
|---|---|
| `Ctrl+N` | New window |
| `Ctrl+O` | Open |
| `Ctrl+S` / `Ctrl+Shift+S` | Save / Save as |
| `F5` | Reload from disk |
| `Ctrl+W` | Close window |
| `Ctrl+F` / `Ctrl+H` | Find / Replace |
| `F3` / `Shift+F3` | Find next / previous |
| `Ctrl+G` | Go to line |
| `Ctrl+E` | Toggle Preview / Source |
| `Alt+Z` | Toggle word wrap |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |
| `Ctrl+Shift+L` | Toggle dark theme |
| `Alt+F` / `E` / `V` / `N` / `H` | Open menus |

In the preview, click a link to open it (`Ctrl+click` on lines showing the source). Click a table to edit its source.

Settings are stored in `%APPDATA%\app.mdv.editor\`.

## Build

Requirements:

- [Node.js](https://nodejs.org/) (LTS)
- [Rust](https://rustup.rs/)
- Visual Studio Build Tools with the C++ workload (2022 or later)

```sh
npm install
npx tauri dev     # run in development mode
npx tauri build   # build release exe and installer
```

Output:

- `src-tauri/target/release/mdv.exe`
- `src-tauri/target/release/bundle/nsis/mdv_x.y.z_x64-setup.exe`

### Release

Pushing a version tag builds mdv on GitHub Actions and publishes a GitHub Release with `mdv.exe` and the installer attached.

1. Update `version` in `src-tauri/tauri.conf.json` (and `package.json` / `src-tauri/Cargo.toml`) and commit.
2. Tag and push:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

The tag must match the version in `tauri.conf.json`, otherwise the workflow fails.

### Project layout

| Path | Contents |
|---|---|
| `src/main.ts` | App logic: files, menus, theme, shortcuts |
| `src/livePreview.ts` | Markdown live preview (CodeMirror decorations) |
| `src/editor.ts` | CodeMirror setup and modes |
| `src/menu.ts` | Menu bar / popup menus |
| `src-tauri/src/file_io.rs` | Reading/writing files, encoding detection |
| `src-tauri/src/settings.rs` | Settings file and theme sync between windows |
| `src-tauri/src/file_watch.rs` | External change detection |

## License

[MIT](LICENSE) © aike
