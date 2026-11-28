# mdv

[English](README.md) | **日本語**

編集もできるシンプルなテキストビューワー（Windows 用）。

mdv は 1 ウィンドウで 1 ファイルを開きます。タブやフォルダのエクスプローラー表示はなく、ファイルを開くたびに軽量なウィンドウが起動します。Markdown ファイルはプレビュー表示のまま、その場で編集できます。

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

[最新のリリース](https://github.com/aike/mdv/releases/latest)から次のどちらかをダウンロードします（自分でビルドする方法は後述）。

| ファイル | 説明 |
|---|---|
| `mdv.exe` | ポータブル版。好きな場所に置いてそのまま実行できます。 |
| `mdv_x.y.z_x64-setup.exe` | インストーラー。`.md` / `.txt` の「プログラムから開く」に登録されます。 |

Microsoft Edge WebView2 ランタイムが必要です（Windows 11 には標準で入っています）。

## 使い方

```
mdv.exe [ファイル]
```

ウィンドウへのドラッグ＆ドロップや、エクスプローラーで `.md` ファイルを mdv に関連付けて開くこともできます。

### キーボードショートカット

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
| `Alt+F` / `E` / `V` / `N` / `H` | メニューを開く |

プレビュー中のリンクはクリックで開きます（記法が表示されている行では `Ctrl+クリック`）。表はクリックするとソース編集になります。

設定は `%APPDATA%\app.mdv.editor\` に保存されます。

## ビルド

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

- `src-tauri/target/release/mdv.exe`
- `src-tauri/target/release/bundle/nsis/mdv_x.y.z_x64-setup.exe`

### リリース手順

バージョンタグを push すると、GitHub Actions でビルドされ、`mdv.exe` とインストーラーを添付した GitHub Release が自動で作成されます。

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
| `src-tauri/src/file_io.rs` | ファイルの読み書き、文字コード判定 |
| `src-tauri/src/settings.rs` | 設定ファイルとウィンドウ間のテーマ同期 |
| `src-tauri/src/file_watch.rs` | 外部変更の検知 |

## ライセンス

[MIT](LICENSE) © aike
