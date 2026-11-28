// OS ごとの差異（パス区切り、改行コード、ショートカット表記）

const ua = navigator.userAgent;
export const IS_MAC = /Macintosh|Mac OS X/.test(ua);
export const IS_WIN = /Windows/.test(ua);

/** 新規ファイルの改行コード */
export const DEFAULT_EOL: "CRLF" | "LF" = IS_WIN ? "CRLF" : "LF";

/**
 * ショートカット表記を OS に合わせる。
 * 定義は Windows 表記（Ctrl+Shift+S）で書き、macOS では ⇧⌘S のように表示する。
 * "F3 / Shift+F3" のような " / " 区切りの複数キーにも対応。
 */
export function formatAccel(accel: string): string {
  if (!IS_MAC) return accel;
  return accel
    .split(" / ")
    .map((k) => {
      const parts = k.split("+");
      const key = parts.pop() ?? "";
      const mods = new Set(parts);
      if (key === "" && k.endsWith("+")) return k; // 念のため
      return (mods.has("Alt") ? "⌥" : "") + (mods.has("Shift") ? "⇧" : "") + (mods.has("Ctrl") ? "⌘" : "") + key;
    })
    .join(" / ");
}
