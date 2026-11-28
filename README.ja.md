# mdo

[English](README.md) | **日本語**

編集もできるシンプルなテキストビューワー（Windows / macOS 用）。

mdo ― Markdown opener は 1 ウィンドウで 1 ファイルを開きます。タブやフォルダのエクスプローラー表示はなく、ファイルを開くたびに軽量なウィンドウが起動します。Markdown ファイルはプレビュー表示のまま、その場で編集できます。
テキストエディタよりもシンプルで、Markdownビューアーよりも便利な、ちょうどいいツールとして作りました。

## 特長

- **Markdown ライブプレビュー編集** — 見出し、強調、リンク、リスト、タスクリスト、引用、コードブロック（シンタックスハイライト付き）、表、画像をその場でレンダリング表示します。カーソルのある行だけ Markdown 記法が表示されるので、プレビューのまま編集できます。元のテキストが勝手に書き換わることはありません。
- **プレビュー / ソース切替** — いつでも行番号付きの Markdown ソース表示に切り替えられます（`Ctrl+E`）。
- **1 ファイル 1 ウィンドウ** — 別のファイルを開くと新しいインスタンスが起動します。
- **ダーク / ライトテーマ** — ボタン 1 つ（または `Ctrl+Shift+L`）で切り替え。設定は保存され、開いているすべてのウィンドウに即座に反映されます。
- **日本語の文字コードに対応** — UTF-8（BOM あり/なし）、Shift_JIS、EUC-JP、ISO-2022-JP、UTF-16 を自動判定し、元の文字コード・改行コードのまま保存します。
- **一般的な編集機能** — 元に戻す/やり直し、検索・置換、行へ移動、折り返し、ズーム。
- **外部変更の検知** — 他のプログラムでファイルが変更されると自動で再読み込みします（未保存の変更がある場合は確認します）。
- **小さく速い** — 約 4 MB。Tauri 製。

## インストール

[最新のリリース](https://github.com/aike/mdo/releases/latest)から次のどちらかをダウンロードします（自分でビルドする方法は後述）。

| ファイル | 説明 |
|---|---|
| `mdo.exe` | ポータブル版。好きな場所に置いてそのまま実行できます。 |
| `mdo_x.y.z_x64-setup.exe` | インストーラー。`.md` / `.txt` の「プログラムから開く」に登録されます。 |

Microsoft Edge WebView2 ランタイムが必要です（Windows 11 には標準で入っています）。

macOS 版は現在配布していません。自分で `mdo.app` をビルドしてください（[macOS でのビルド](#macos-でのビルド)を参照）。

## 使い方

```
mdo.exe [ファイル]
```

ウィンドウへのドラッグ＆ドロップや、エクスプローラー（macOS では Finder）で `.md` ファイルを mdo に関連付けて開くこともできます。

### キーボードショートカット

macOS では `Ctrl` の代わりに `⌘`、`Alt` の代わりに `⌥` を使います。置換は macOS では `⌥⌘F` です。

| キー | 動作 |
|---|---|
| `Ctrl+N` | 新しいウィンドウ |
| `Ctrl+O` | 開く |
| `Ctrl+S` / `Ctrl+Shift+S` | 保存 / 名前を付けて保存 |
| `F5` | ディスクから再読み込み |
| `Ctrl+W` | ウィンドウを閉じる |
| `Ctrl+F` / `Ctrl+H` | 検索 / 置換 |
| `F3` / `Shift+F3` | 次を検索 / 前を検索 |
| `Ctrl+G` | 行へ移動 |
| `Ctrl+E` | プレビュー / ソース切替 |
| `Alt+Z` | 折り返しの切替 |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | 拡大 / 縮小 / リセット |
| `Ctrl+Shift+L` | ダークテーマの切替 |
| `Alt+F` / `E` / `V` / `H` | メニューを開く |

プレビュー中のリンクはクリックで開きます（記法が表示されている行では `Ctrl+クリック`）。表はクリックするとソース編集になります。

設定は `%APPDATA%\app.mdo.editor\`（Windows）または `~/Library/Application Support/app.mdo.editor/`（macOS）に保存されます。

## ビルド

### Windows でのビルド

必要なもの:

- [Node.js](https://nodejs.org/)（LTS）
- [Rust](https://rustup.rs/)
- Visual Studio Build Tools（C++ ワークロード、2022 以降）

```sh
npm install
npx tauri dev     # 開発モードで起動
npx tauri build   # リリース版 exe とインストーラーを作成
```

出力先:

- `src-tauri/target/release/mdo.exe`
- `src-tauri/target/release/bundle/nsis/mdo_x.y.z_x64-setup.exe`

### macOS でのビルド

必要なもの:

- macOS 10.15 以降
- Xcode Command Line Tools（`xcode-select --install`）
- [Node.js](https://nodejs.org/)（LTS）
- [Rust](https://rustup.rs/)

```sh
npm install
npx tauri dev     # 開発モードで起動
npx tauri build   # mdo.app と .dmg を作成
```

出力先:

- `src-tauri/target/release/bundle/macos/mdo.app`
- `src-tauri/target/release/bundle/dmg/mdo_x.y.z_aarch64.dmg`（Intel Mac では `x64`）

Apple Silicon と Intel の両方で動くユニバーサルバイナリを作る場合:

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npx tauri build --target universal-apple-darwin
```

アプリはコード署名されていません。macOS に開くのを拒否された場合は、`mdo.app` を右クリックして「開く」を選ぶか、`xattr -cr /Applications/mdo.app` を実行してください。

### リリース手順

バージョンタグを push すると、GitHub Actions でビルドされ、`mdo.exe` とインストーラーを添付した GitHub Release が自動で作成されます。

1. `src-tauri/tauri.conf.json` の `version`（あわせて `package.json` / `src-tauri/Cargo.toml`）を更新してコミット
2. タグを付けて push

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

タグと `tauri.conf.json` のバージョンが一致しない場合、ワークフローはエラーになります。

### ディレクトリ構成

| パス | 内容 |
|---|---|
| `src/main.ts` | アプリ本体（ファイル操作、メニュー、テーマ、ショートカット） |
| `src/livePreview.ts` | Markdown ライブプレビュー（CodeMirror のデコレーション） |
| `src/editor.ts` | CodeMirror の設定と表示モード |
| `src/menu.ts` | メニューバー / ポップアップメニュー |
| `src/platform.ts` | OS ごとの差異（パス、改行コード、ショートカット表記） |
| `src-tauri/src/file_io.rs` | ファイルの読み書き、文字コード判定 |
| `src-tauri/src/settings.rs` | 設定ファイルとウィンドウ間のテーマ同期 |
| `src-tauri/src/file_watch.rs` | 外部変更の検知 |
| `src-tauri/tauri.windows.conf.json` / `tauri.macos.conf.json` | OS ごとのバンドル設定 |

## ライセンス

[MIT](LICENSE) © aike
