// Zero-innerHTML DOM builder helpers, Toast controller, and accessible Bottom Sheet manager.

import { createIcon } from './icons.js';

/**
 * Safely clear all child nodes from a container without innerHTML.
 * @param {Element} node
 */
export function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

/**
 * Create an element safely with textContent / attribute / event bindings (zero innerHTML).
 * @param {string} tag
 * @param {Record<string, any>} [attrs]
 * @param {...(Node | string | number | null | undefined | false)} children
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'style') {
        continue;
      } else if (k === 'className') {
        node.className = String(v);
      } else if (k === 'text') {
        node.textContent = String(v);
      } else if (k === 'dataset' && typeof v === 'object') {
        for (const [dk, dv] of Object.entries(v)) {
          node.dataset[dk] = String(dv);
        }
      } else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (k === 'disabled' || k === 'checked' || k === 'required' || k === 'hidden') {
        node[k] = Boolean(v);
      } else if (k === 'value') {
        node.value = String(v);
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) {
      node.appendChild(child);
    } else {
      node.appendChild(document.createTextNode(String(child)));
    }
  }
  return node;
}

/**
 * Non-blocking Toast notification manager.
 */
export class ToastManager {
  constructor(container) {
    this.container = container;
    this._timer = null;
  }

  show(message, durationMs = 2800) {
    clearNode(this.container);
    const toast = el('div', { className: 'toast-box', role: 'status', 'aria-live': 'polite' }, message);
    this.container.appendChild(toast);
    this.container.hidden = false;

    if (this._timer !== null) {
      window.clearTimeout(this._timer);
    }
    this._timer = window.setTimeout(() => {
      this.container.hidden = true;
      clearNode(this.container);
      this._timer = null;
    }, durationMs);
  }
}

/**
 * Accessible Bottom Sheet controller:
 * - role="dialog", aria-modal="true", max-height: 88dvh, internal vertical scrolling
 * - Moves focus into open sheet and restores focus to trigger element on close
 * - Syncs with NavStateManager for Android Back swipe
 */
export class BottomSheetManager {
  constructor(backdropEl, navManager) {
    this.backdropEl = backdropEl;
    this.navManager = navManager;
    this.isOpen = false;
    this._previousFocus = null;
    this._onCloseCallback = null;

    this.backdropEl.addEventListener('click', (ev) => {
      if (ev.target === this.backdropEl) {
        this.close(true);
      }
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && this.isOpen) {
        this.close(true);
      }
    });
  }

  /**
   * Open a Bottom Sheet with title, body DOM nodes, optional sticky footer, and close hook.
   * @param {{
   *   title: string,
   *   subtitle?: string,
   *   body: Node | Node[],
   *   footer?: Node | null,
   *   onClose?: () => void,
   * }} config
   */
  open({ title, subtitle, body, footer = null, onClose = null }) {
    if (this.isOpen && this._onCloseCallback) {
      const prevCb = this._onCloseCallback;
      this._onCloseCallback = null;
      prevCb();
    }

    this._previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this._onCloseCallback = onClose;

    clearNode(this.backdropEl);

    const titleId = `sheet-title-${Date.now()}`;
    const closeBtn = el(
      'button',
      {
        type: 'button',
        className: 'icon-btn',
        'aria-label': `Close ${title}`,
        onClick: () => this.close(true),
      },
      createIcon('close', 20)
    );

    const headerText = el(
      'div',
      { className: 'sheet-header-text' },
      el('h2', { id: titleId, className: 'sheet-title', text: title }),
      subtitle ? el('p', { className: 'sheet-subtitle', text: subtitle }) : null
    );

    const header = el('div', { className: 'sheet-header' }, headerText, closeBtn);
    const bodyWrap = el('div', { className: 'sheet-body' });

    if (Array.isArray(body)) {
      for (const n of body) {
        if (n) bodyWrap.appendChild(n);
      }
    } else if (body) {
      bodyWrap.appendChild(body);
    }

    const sheet = el(
      'div',
      {
        className: 'bottom-sheet',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': titleId,
        tabindex: '-1',
      },
      el('div', { className: 'sheet-handle', 'aria-hidden': 'true' }),
      header,
      bodyWrap,
      footer ? el('div', { className: 'sheet-footer' }, footer) : null
    );

    this.backdropEl.appendChild(sheet);
    this.backdropEl.hidden = false;
    document.body.classList.add('sheet-open');
    this.isOpen = true;
    this.navManager.enter('sheet');

    // Move focus into the dialog cleanly
    window.requestAnimationFrame(() => {
      const focusable = sheet.querySelector(
        'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), button:not([disabled])'
      );
      if (focusable instanceof HTMLElement) {
        focusable.focus({ preventScroll: true });
      } else {
        sheet.focus({ preventScroll: true });
      }
    });
  }

  /**
   * Close the currently open Bottom Sheet.
   * @param {boolean} [initiatedByUi]
   */
  close(initiatedByUi = true) {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.backdropEl.hidden = true;
    clearNode(this.backdropEl);
    document.body.classList.remove('sheet-open');

    const cb = this._onCloseCallback;
    this._onCloseCallback = null;

    if (initiatedByUi) {
      this.navManager.leaveTo('idle');
    }

    if (cb) cb();

    if (this._previousFocus && document.contains(this._previousFocus)) {
      try {
        this._previousFocus.focus({ preventScroll: true });
      } catch {
        // Ignore
      }
    }
    this._previousFocus = null;
  }
}
