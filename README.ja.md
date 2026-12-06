# mdo

[English](README.md) | **日本語**

編集もできるシンプルなテキストビューアー（Windows / macOS 用）。

mdo ― Markdown opener は 1 ウィンドウで 1 ファイルを開きます。タブやフォルダのエクスプローラー表示はなく、ファイルを開くたびに軽量なウィンドウが起動します。Markdown ファイルはプレビュー表示のまま、その場で編集できます。
テキストエディタよりもシンプルで、Markdownビューアーよりも便利な、ちょうどいいツールとして作りました。

![Markdown ファイルをライブプレビューで表示している mdo](ss.ja.png)

## 特長

- **Markdown ライブプレビュー編集** — 見出し、強調、リンク、リスト、タスクリスト、引用、コードブロック（シンタックスハイライト付き）、表、画像をその場でレンダリング表示します。カーソルのある行だけ Markdown 記法が表示されるので、プレビューのまま編集できます。元のテキストが勝手に書き換わることはありません。HTML の `<img>` タグも表示します。安全のため、画像（`![]()` と `<img>`）は文書と同じフォルダかその下にある JPEG / PNG / GIF / WebP / SVG / BMP だけを読み込み、外部 URL や絶対パスの画像は読み込みません。
- **プレビュー / ソース切替** — いつでも行番号付きの Markdown ソース表示に切り替えられます（`Ctrl+E`）。
- **1 ファイル 1 ウィンドウ** — 別のファイルを開くと新しいインスタンスが起動します。すでに開いているファイルを開こうとすると、そのウィンドウを最前面に表示します。
- **ダーク / ライトテーマ** — ボタン 1 つ（または `Ctrl+Shift+L`）で切り替え。設定は保存され、開いているすべてのウィンドウに即座に反映されます。
- **日本語の文字コードに対応** — UTF-8（BOM あり/なし）、Shift_JIS、EUC-JP、ISO-2022-JP、UTF-16 を自動判定し、元の文字コード・改行コードのまま保存します。
- **一般的な編集機能** — 元に戻す/やり直し、検索・置換、行へ移動、折り返し、ズーム、最近使ったファイル（Open Recent。全ウィンドウで共有）。
- **外部変更の検知** — 他のプログラムでファイルが変更されると自動で再読み込みします（未保存の変更がある場合は確認します）。
- **小さく速い** — 約 5 MB。Tauri 製。

## インストール

[最新のリリース](https://github.com/aike/mdo/releases/latest)から使う OS に合ったファイルをダウンロードします（自分でビルドする方法は後述）。

| ファイル | 説明 |
|---|---|
| `mdo.exe` | Windows 用ポータブル版 |
| `mdo_x.y.z_x64-setup.exe` | Windows 用インストーラー。`.md` / `.txt` の「プログラムから開く」に登録されます。 |
| `mdo_x.y.z_aarch64.dmg` | macOS（Apple Silicon）用ディスクイメージ。開いて `mdo.app` をアプリケーションフォルダにドラッグします。 |

- **Windows**: `mdo.exe` は好きな場所に置いてそのまま実行できます。Microsoft Edge WebView2 ランタイムが必要です（Windows 11 には標準で入っています）。
- **macOS**: Apple Silicon（M1 以降）の Mac と macOS 11 以降が必要です。Intel Mac 向けは配布していません（ユニバーサルバイナリを自分でビルドすることはできます。後述）。Developer ID で署名し、Apple の公証（Notarization）を受けているので、Gatekeeper の警告なしで開けます。

## 使い方

```
mdo.exe [ファイル]          # Windows
open -a mdo [ファイル]      # macOS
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

- macOS 11 以降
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
- `src-tauri/target/release/bundle/dmg/mdo_x.y.z_aarch64.dmg`

Intel Mac でも動くユニバーサルバイナリを作る場合（配布はしていません。自分で使う場合向け）:

```sh
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npx tauri build --target universal-apple-darwin
```

`npx tauri build` だけで作ったアプリは署名されていません。macOS に開くのを拒否された場合は、`mdo.app` を右クリックして「開く」を選ぶか、`xattr -cr /Applications/mdo.app` を実行してください。

#### 署名・公証付きのビルド

`scripts/release-mac.sh` は `mdo.app` と `.dmg` をビルドし、Developer ID での署名、Apple への公証、公証チケットの埋め込み（staple）までを行います。

最初に一度だけ行う準備:

1. [Apple Developer Program](https://developer.apple.com/programs/) に登録し、**Developer ID Application** 証明書をログインキーチェーンに入れます（`security find-identity -v -p codesigning` で確認できます）。
2. [App 用パスワード](https://account.apple.com)を発行し、公証用の認証情報をキーチェーンに保存します。パスワードは入力を求められたときに打つので、シェルの履歴には残りません。Claude Code などのツール内ではなく、通常のターミナルで実行してください。

   ```sh
   xcrun notarytool store-credentials mdo-notary --apple-id <Apple ID> --team-id <Team ID>
   ```

ビルド:

```sh
scripts/release-mac.sh   # Apple Silicon の Mac で実行
```

出力先は `dist-mac/mdo_x.y.z_aarch64.dmg` です（`--universal` を付けると Intel 用のコードも含めます）。署名 ID や認証情報のプロファイル名は、環境変数 `APPLE_SIGNING_IDENTITY` / `NOTARY_PROFILE` で変更できます。

### リリース手順

バージョンタグを push すると、GitHub Actions で Windows 版がビルドされ、`mdo.exe` とインストーラーを添付した GitHub Release が自動で作成されます。macOS 版のディスクイメージは手元の Mac でビルドして、同じリリースに追加します。

1. `src-tauri/tauri.conf.json`、`package.json`、`src-tauri/Cargo.toml` の `version` を更新（ロックファイルも更新するため、`npm install` と、`src-tauri` で `cargo update -p mdo` を実行）。`CHANGELOG.md` の `## [Unreleased]` を `## [x.y.z] - YYYY-MM-DD` に書き換え（その上に空の `## [Unreleased]` を追加）てコミット
2. タグを付けて push

   ```sh
   git tag v1.0.0
   git push origin v1.0.0
   ```

   タグと `tauri.conf.json` のバージョンが一致しない場合、ワークフローはエラーになります。リリースノートには `CHANGELOG.md` の該当バージョンの節が使われ、その節がない・空の場合もエラーになります。
3. Mac で署名済みのディスクイメージをビルドし、リリースに添付（GitHub のリリースページからアップロードするか、[GitHub CLI](https://cli.github.com/) を使用）

   ```sh
   scripts/release-mac.sh
   gh release upload v1.0.0 dist-mac/mdo_1.0.0_aarch64.dmg
   ```

### ディレクトリ構成

| パス | 内容 |
|---|---|
| `src/main.ts` | アプリ本体（ファイル操作、メニュー、テーマ、ショートカット） |
| `src/livePreview.ts` | Markdown ライブプレビュー（CodeMirror のデコレーション） |
| `src/editor.ts` | CodeMirror の設定と表示モード |
| `src/menu.ts` | メニューバー / ポップアップメニュー |
| `src/inline.ts` | 表セル用のインライン Markdown レンダラ |
| `src/modal.ts` | アプリ内モーダルダイアログ |
| `src/platform.ts` | OS ごとの差異（パス、改行コード、ショートカット表記） |
| `src-tauri/src/file_io.rs` | ファイルの読み書き、文字コード判定 |
| `src-tauri/src/settings.rs` | 設定ファイルとウィンドウ間のテーマ同期 |
| `src-tauri/src/file_watch.rs` | 外部変更の検知 |
| `src-tauri/src/instances.rs` | 同じファイルを開いているウィンドウの検出と前面表示 |
| `src-tauri/src/recent.rs` | 全ウィンドウで共有する Open Recent の一覧 |
| `src-tauri/tauri.windows.conf.json` / `tauri.macos.conf.json` | OS ごとのバンドル設定 |
| `scripts/release-mac.sh` | 署名・公証付きの macOS ビルド |
| `CHANGELOG.md` | 変更履歴（GitHub Release のリリースノートにも使用） |

## ライセンス

[MIT](LICENSE) © aike
