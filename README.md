# mdo

**English** | [日本語](README.ja.md)

A simple text viewer you can also edit — for Windows and macOS.

mdo — Markdown opener — opens one file per window. There are no tabs and no folder explorer: each file you open gets its own lightweight window. Markdown files are shown as a rendered preview that you can edit in place.
It's meant to be just right: simpler than a text editor, more useful than a Markdown viewer.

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

Download one of the following from the [latest release](https://github.com/aike/mdo/releases/latest) (or build it yourself, see below):

| File | Description |
|---|---|
| `mdo.exe` | Portable executable. Put it anywhere and run. |
| `mdo_x.y.z_x64-setup.exe` | Installer. Registers mdo in "Open with" for `.md` / `.txt`. |

Requires the Microsoft Edge WebView2 Runtime, which is preinstalled on Windows 11.

macOS builds are not published yet; build `mdo.app` yourself (see [Build on macOS](#build-on-macos)).

## Usage

```
mdo.exe [file]
```

You can also drag and drop files onto the window, or associate `.md` files with mdo in Explorer (Finder on macOS).

### Keyboard shortcuts

On macOS, use `⌘` instead of `Ctrl` and `⌥` instead of `Alt`. Replace is `⌥⌘F` on macOS.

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
| `Alt+F` / `E` / `V` / `H` | Open menus |

In the preview, click a link to open it (`Ctrl+click` on lines showing the source). Click a table to edit its source.

Settings are stored in `%APPDATA%\app.mdo.editor\` (Windows) or `~/Library/Application Support/app.mdo.editor/` (macOS).

## Build

### Build on Windows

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

- `src-tauri/target/release/mdo.exe`
- `src-tauri/target/release/bundle/nsis/mdo_x.y.z_x64-setup.exe`

### Build on macOS

Requirements:

- macOS 10.15 or later
- Xcode Command Line Tools (`xcode-select --install`)
- [Node.js](https://nodejs.org/) (LTS)
- [Rust](https://rustup.rs/)

```sh
npm install
npx tauri dev     # run in development mode
npx tauri build   # build mdo.app and .dmg
```

Output:

- `src-tauri/target/release/bundle/macos/mdo.app`
- `src-tauri/target/release/bundle/dmg/mdo_x.y.z_aarch64.dmg` (`x64` on Intel Macs)

To build a universal binary for both Apple Silicon and Intel:

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npx tauri build --target universal-apple-darwin
```

The app is not code-signed. If macOS refuses to open it, right-click `mdo.app` and choose **Open**, or run `xattr -cr /Applications/mdo.app`.

### Release

Pushing a version tag builds mdo on GitHub Actions and publishes a GitHub Release with `mdo.exe` and the installer attached.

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
| `src/platform.ts` | OS differences (paths, line endings, shortcut labels) |
| `src-tauri/src/file_io.rs` | Reading/writing files, encoding detection |
| `src-tauri/src/settings.rs` | Settings file and theme sync between windows |
| `src-tauri/src/file_watch.rs` | External change detection |
| `src-tauri/tauri.windows.conf.json` / `tauri.macos.conf.json` | Platform-specific bundle settings |

## License

[MIT](LICENSE) © aike
