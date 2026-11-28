// アプリ内モーダルダイアログ（ネイティブダイアログと違いシステム音が鳴らず、テーマにも追従する）

let current: { el: HTMLElement; close: () => void } | null = null;

export const isModalOpen = () => current !== null;

export function closeModal() {
  current?.close();
}

export function showModal(title: string, body: HTMLElement, opts: { wide?: boolean } = {}): Promise<void> {
  closeModal();
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const dialog = document.createElement("div");
    dialog.className = "modal" + (opts.wide ? " wide" : "");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");

    const header = document.createElement("div");
    header.className = "modal-title";
    header.textContent = title;
    const content = document.createElement("div");
    content.className = "modal-body";
    content.appendChild(body);
    const footer = document.createElement("div");
    footer.className = "modal-footer";
    const ok = document.createElement("button");
    ok.className = "modal-ok";
    ok.textContent = "OK";
    footer.appendChild(ok);
    dialog.append(header, content, footer);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    const close = () => {
      backdrop.remove();
      current = null;
      resolve();
    };
    ok.addEventListener("click", close);
    backdrop.addEventListener("mousedown", (e) => {
      if (e.target === backdrop) {
        e.preventDefault();
        close();
      }
    });
    current = { el: backdrop, close };
    ok.focus();
  });
}

/** h(tag, className, text) の小さなヘルパー */
export function h(tag: string, className?: string, text?: string): HTMLElement {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
