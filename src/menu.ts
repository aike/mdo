// HTML で描画するメニューバー / ポップアップメニュー（テーマに追従させるためネイティブメニューは使わない）
import { formatAccel } from "./platform";

export type MenuItem =
  | {
      label: string;
      accel?: string;
      action?: () => void;
      checked?: boolean;
      disabled?: boolean;
      submenu?: MenuItem[];
    }
  | "separator";

export interface TopMenu {
  label: string;
  /** Alt+この文字で開く */
  mnemonic: string;
  items: () => MenuItem[];
}

type Entry = Exclude<MenuItem, "separator">;
interface Level {
  panel: HTMLElement;
  items: MenuItem[];
  rows: (HTMLElement | null)[];
  index: number;
}

export class Menus {
  private levels: Level[] = [];
  private topButtons: HTMLButtonElement[] = [];
  private activeTop = -1;

  constructor(
    private bar: HTMLElement,
    private menus: TopMenu[],
    private afterClose: () => void,
  ) {
    menus.forEach((m, i) => {
      const b = document.createElement("button");
      b.className = "menubar-item";
      const k = m.label.toLowerCase().indexOf(m.mnemonic.toLowerCase());
      b.innerHTML = k < 0 ? m.label : `${m.label.slice(0, k)}<u>${m.label[k]}</u>${m.label.slice(k + 1)}`;
      b.addEventListener("mousedown", (e) => {
        e.preventDefault();
        if (this.activeTop === i) this.close();
        else this.openTop(i);
      });
      b.addEventListener("mouseenter", () => {
        if (this.activeTop >= 0 && this.activeTop !== i) this.openTop(i);
      });
      bar.appendChild(b);
      this.topButtons.push(b);
    });
    document.addEventListener("mousedown", (e) => {
      if (!this.isOpen) return;
      const t = e.target as Node;
      if (this.bar.contains(t) || this.levels.some((l) => l.panel.contains(t))) return;
      this.close();
    });
    window.addEventListener("blur", () => this.close());
    window.addEventListener("resize", () => this.close());
  }

  get isOpen() {
    return this.levels.length > 0;
  }

  openTop(i: number, selectFirst = false) {
    this.closePanels();
    this.activeTop = i;
    this.topButtons.forEach((b, j) => b.classList.toggle("open", j === i));
    const r = this.topButtons[i].getBoundingClientRect();
    this.openPanel(this.menus[i].items(), r.left, r.bottom, null);
    if (selectFirst) this.move(0, 1);
  }

  /** 任意の要素を基準にポップアップ表示（placement: above=要素の上に、右端揃え） */
  popup(items: MenuItem[], anchor: HTMLElement) {
    this.close();
    const r = anchor.getBoundingClientRect();
    const panel = this.openPanel(items, 0, 0, null);
    const pr = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(4, Math.min(r.right - pr.width, innerWidth - pr.width - 4))}px`;
    panel.style.top = `${Math.max(4, r.top - pr.height - 2)}px`;
  }

  close() {
    const wasOpen = this.isOpen;
    this.closePanels();
    this.activeTop = -1;
    this.topButtons.forEach((b) => b.classList.remove("open"));
    if (wasOpen) this.afterClose();
  }

  matchMnemonic(key: string): number {
    return this.menus.findIndex((m) => m.mnemonic.toLowerCase() === key.toLowerCase());
  }

  /** メニュー表示中のキー操作。処理したら true */
  handleKey(e: KeyboardEvent): boolean {
    const level = this.levels[this.levels.length - 1];
    if (!level) return false;
    switch (e.key) {
      case "Escape":
        if (this.levels.length > 1) this.closeFrom(this.levels.length - 1);
        else this.close();
        return true;
      case "ArrowDown":
        this.move(this.levels.length - 1, 1);
        return true;
      case "ArrowUp":
        this.move(this.levels.length - 1, -1);
        return true;
      case "ArrowRight": {
        const item = level.items[level.index];
        if (item && item !== "separator" && item.submenu && !item.disabled) {
          this.openSub(this.levels.length - 1, level.index);
          this.move(this.levels.length - 1, 1);
        } else if (this.activeTop >= 0) {
          this.openTop((this.activeTop + 1) % this.menus.length, true);
        }
        return true;
      }
      case "ArrowLeft":
        if (this.levels.length > 1) this.closeFrom(this.levels.length - 1);
        else if (this.activeTop >= 0) this.openTop((this.activeTop - 1 + this.menus.length) % this.menus.length, true);
        return true;
      case "Enter":
      case " ": {
        const item = level.items[level.index];
        if (item && item !== "separator") this.activate(this.levels.length - 1, level.index, item);
        return true;
      }
      case "Alt":
        this.close();
        return true;
    }
    if (e.altKey && this.activeTop >= 0) {
      const i = this.matchMnemonic(e.key);
      if (i >= 0) this.openTop(i, true);
    }
    return true; // メニュー表示中は他のキーをエディタに渡さない
  }

  // ------------------------------------------------------------ internals

  private openPanel(items: MenuItem[], x: number, y: number, parentRow: HTMLElement | null): HTMLElement {
    const depth = this.levels.length;
    const panel = document.createElement("div");
    panel.className = "menu-panel";
    panel.addEventListener("mousedown", (e) => e.preventDefault());
    const rows: (HTMLElement | null)[] = [];
    items.forEach((item, idx) => {
      if (item === "separator") {
        const sep = document.createElement("div");
        sep.className = "menu-sep";
        panel.appendChild(sep);
        rows.push(null);
        return;
      }
      const row = document.createElement("div");
      row.className = "menu-item" + (item.disabled ? " disabled" : "");
      const check = document.createElement("span");
      check.className = "menu-check";
      check.textContent = item.checked ? "✓" : "";
      const label = document.createElement("span");
      label.className = "menu-label";
      label.textContent = item.label;
      const accel = document.createElement("span");
      accel.className = "menu-accel";
      accel.textContent = item.submenu ? "›" : formatAccel(item.accel ?? "");
      row.append(check, label, accel);
      row.addEventListener("mouseenter", () => {
        this.setIndex(depth, idx);
        if (item.submenu && !item.disabled) this.openSub(depth, idx);
      });
      row.addEventListener("click", () => this.activate(depth, idx, item));
      panel.appendChild(row);
      rows.push(row);
    });
    document.body.appendChild(panel);
    this.levels.push({ panel, items, rows, index: -1 });

    const pr = panel.getBoundingClientRect();
    if (parentRow) {
      const r = parentRow.getBoundingClientRect();
      x = r.right + pr.width > innerWidth ? r.left - pr.width : r.right;
      y = Math.min(r.top - 4, innerHeight - pr.height - 4);
    }
    panel.style.left = `${Math.max(0, Math.min(x, innerWidth - pr.width))}px`;
    panel.style.top = `${Math.max(0, y)}px`;
    return panel;
  }

  private openSub(depth: number, idx: number) {
    const level = this.levels[depth];
    const item = level.items[idx] as Entry;
    if (this.levels[depth + 1] && this.levels[depth + 1].items === item.submenu) return;
    this.closeFrom(depth + 1);
    this.openPanel(item.submenu!, 0, 0, level.rows[idx]);
  }

  private activate(depth: number, idx: number, item: Entry) {
    if (item.disabled) return;
    if (item.submenu) {
      this.openSub(depth, idx);
      this.move(depth + 1, 1);
      return;
    }
    this.close();
    item.action?.();
  }

  private setIndex(depth: number, idx: number) {
    const level = this.levels[depth];
    if (!level) return;
    level.index = idx;
    level.rows.forEach((r, i) => r?.classList.toggle("active", i === idx));
    if (this.levels.length > depth + 1) {
      const item = level.items[idx];
      const sub = this.levels[depth + 1];
      if (!(item && item !== "separator" && item.submenu === sub.items)) this.closeFrom(depth + 1);
    }
  }

  private move(depth: number, dir: 1 | -1) {
    const level = this.levels[depth];
    if (!level) return;
    const n = level.items.length;
    let i = level.index;
    for (let step = 0; step < n; step++) {
      i = (i + dir + n) % n;
      const item = level.items[i];
      if (item !== "separator" && !item.disabled) {
        this.setIndex(depth, i);
        return;
      }
    }
  }

  private closeFrom(depth: number) {
    for (const l of this.levels.splice(depth)) l.panel.remove();
  }

  private closePanels() {
    this.closeFrom(0);
  }
}
