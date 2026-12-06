# mdo

**English** | [日本語](README.ja.md)

A simple text viewer you can also edit — for Windows and macOS.

mdo — Markdown opener — opens one file per window. There are no tabs and no folder explorer: each file you open gets its own lightweight window. Markdown files are shown as a rendered preview that you can edit in place.
It's meant to be just right: simpler than a text editor, more useful than a Markdown viewer.

![mdo showing a Markdown file in the live preview](ss.png)

## Features

- **Markdown live preview editing** — headings, emphasis, links, lists, task lists, quotes, code blocks (syntax highlighted), tables and images are rendered inline. Only the line under the cursor shows its Markdown syntax, so you can edit while staying in the preview. The source text is never rewritten. HTML `<img>` tags are shown too. For safety, images (both `![]()` and `<img>`) are loaded only from JPEG / PNG / GIF / WebP / SVG / BMP files in the same folder as the document or below it; remote URLs and absolute paths are not loaded.
- **Preview / Source toggle** — switch to plain Markdown source with line numbers at any time (`Ctrl+E`).
- **One window per file** — opening another file starts a new instance. If the file is already open, its window is brought to the front instead.
- **Dark / Light theme** — one click (or `Ctrl+Shift+L`). The choice is saved and applied to every open window immediately.
- **Japanese encodings** — auto-detects UTF-8 (with/without BOM), Shift_JIS, EUC-JP, ISO-2022-JP and UTF-16, and saves back in the original encoding and line endings.
- **Standard editing** — undo/redo, find & replace, go to line, word wrap, zoom, Open Recent (shared by all windows).
- **External change detection** — reloads automatically when the file is changed by another program (asks first if you have unsaved changes).
- **Small and fast** — about 5 MB, built with Tauri.

## Install

Download the file for your OS from the [latest release](https://github.com/aike/mdo/releases/latest) (or build it yourself, see below):

| File | Description |
|---|---|
| `mdo.exe` | Windows portable executable. |
| `mdo_x.y.z_x64-setup.exe` | Windows installer. Registers mdo in "Open with" for `.md` / `.txt`. |
| `mdo_x.y.z_aarch64.dmg` | macOS disk image for Apple Silicon. Open it and drag `mdo.app` to Applications. |

- **Windows**: `mdo.exe` is portable — put it anywhere and run. Requires the Microsoft Edge WebView2 Runtime, which is preinstalled on Windows 11.
- **macOS**: requires an Apple Silicon Mac (M1 or later) with macOS 11 or later. Intel Macs are not supported by the release builds (you can still build a universal binary yourself, see below). The app is signed with a Developer ID and notarized by Apple, so it opens without Gatekeeper warnings.

## Usage

```
mdo.exe [file]          # Windows
open -a mdo [file]      # macOS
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

- macOS 11 or later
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
- `src-tauri/target/release/bundle/dmg/mdo_x.y.z_aarch64.dmg`

To build a universal binary that also runs on Intel Macs (not distributed, for your own use):

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npx tauri build --target universal-apple-darwin
```

A plain `npx tauri build` produces an unsigned app. If macOS refuses to open it, right-click `mdo.app` and choose **Open**, or run `xattr -cr /Applications/mdo.app`.

#### Signed and notarized build

`scripts/release-mac.sh` builds `mdo.app` and a `.dmg`, signs both with your Developer ID, notarizes them with Apple and staples the tickets.

One-time setup:

1. Join the [Apple Developer Program](https://developer.apple.com/programs/) and install a **Developer ID Application** certificate in your login keychain (check with `security find-identity -v -p codesigning`).
2. Create an [app-specific password](https://account.apple.com) and store notarization credentials in the keychain. Run this in a regular terminal; it prompts for the password so it never appears in your shell history:

   ```sh
   xcrun notarytool store-credentials mdo-notary --apple-id <Apple ID> --team-id <Team ID>
   ```

Then:

```sh
scripts/release-mac.sh   # run on an Apple Silicon Mac
```

Output: `dist-mac/mdo_x.y.z_aarch64.dmg` (pass `--universal` to also include Intel code). Override the identity or profile with the `APPLE_SIGNING_IDENTITY` / `NOTARY_PROFILE` environment variables.

### Release

Pushing a version tag builds the Windows version on GitHub Actions and publishes a GitHub Release with `mdo.exe` and the installer attached. The macOS disk image is built locally and added to the same release.

1. Update `version` in `src-tauri/tauri.conf.json`, `package.json` and `src-tauri/Cargo.toml` (also run `npm install` and `cargo update -p mdo` in `src-tauri` to refresh the lock files). In `CHANGELOG.md`, rename the `## [Unreleased]` section to `## [x.y.z] - YYYY-MM-DD` (and add a new empty `## [Unreleased]` above it). Commit.
2. Tag and push:

   ```sh
   git tag v1.0.0
   git push origin v1.0.0
   ```

   The tag must match the version in `tauri.conf.json`, otherwise the workflow fails. The release notes are taken from the matching section of `CHANGELOG.md`; the workflow also fails if that section is missing or empty.
3. On a Mac, build the signed disk image and attach it to the release (on the GitHub release page, or with the [GitHub CLI](https://cli.github.com/)):

   ```sh
   scripts/release-mac.sh
   gh release upload v1.0.0 dist-mac/mdo_1.0.0_aarch64.dmg
   ```

### Project layout

| Path | Contents |
|---|---|
| `src/main.ts` | App logic: files, menus, theme, shortcuts |
| `src/livePreview.ts` | Markdown live preview (CodeMirror decorations) |
| `src/editor.ts` | CodeMirror setup and modes |
| `src/menu.ts` | Menu bar / popup menus |
| `src/inline.ts` | Inline Markdown renderer for table cells |
| `src/modal.ts` | In-app modal dialogs |
| `src/platform.ts` | OS differences (paths, line endings, shortcut labels) |
| `src-tauri/src/file_io.rs` | Reading/writing files, encoding detection |
| `src-tauri/src/settings.rs` | Settings file and theme sync between windows |
| `src-tauri/src/file_watch.rs` | External change detection |
| `src-tauri/src/instances.rs` | Finding the window that already has a file open and bringing it to the front |
| `src-tauri/src/recent.rs` | Open Recent list shared by all windows |
| `src-tauri/tauri.windows.conf.json` / `tauri.macos.conf.json` | Platform-specific bundle settings |
| `scripts/release-mac.sh` | Signed and notarized macOS build |
| `CHANGELOG.md` | Change history (also used as the GitHub Release notes) |

## License

[MIT](LICENSE) © aike
