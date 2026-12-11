// Central Android Gesture Navigation State Manager & Lifecycle Guard.
// Maintains at most ONE history sentinel entry so stale history never stacks and
// Result Sheets / Bottom Sheets never suffer async history.back() race conditions.

export class NavStateManager {
  /**
   * @param {{
   *   onCloseSheet: () => void,
   *   onPauseSession: () => void,
   *   onShowToast: (msg: string) => void,
   *   onPageHideCleanup: () => void,
   * }} handlers
   */
  constructor(handlers) {
    this.handlers = handlers;
    /** @type {'idle' | 'session' | 'sheet'} */
    this.state = 'idle';
    this._hasSentinel = false;
    this._rearmTimer = null;

    this._onPopState = this._handlePopState.bind(this);
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    this._onPageHide = this._handlePageHide.bind(this);
    this._onFirstInteraction = this._handleFirstInteraction.bind(this);

    window.addEventListener('popstate', this._onPopState);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    window.addEventListener('pagehide', this._onPageHide);
    window.addEventListener('pointerdown', this._onFirstInteraction, { passive: true, once: true });
    window.addEventListener('keydown', this._onFirstInteraction, { passive: true, once: true });
  }

  _clearRearmTimer() {
    if (this._rearmTimer !== null) {
      window.clearTimeout(this._rearmTimer);
      this._rearmTimer = null;
    }
  }

  _armSentinel() {
    this._clearRearmTimer();
    if (this._hasSentinel) return;
    try {
      window.history.pushState({ dictionSentinel: true }, '');
      this._hasSentinel = true;
    } catch {
      // Ignore restricted history environments
    }
  }

  _handleFirstInteraction() {
    this._armSentinel();
  }

  /**
   * Transition to 'sheet' or 'session' and ensure at most one sentinel entry exists.
   * @param {'sheet' | 'session'} nextState
   */
  enter(nextState) {
    this.state = nextState;
    this._armSentinel();
  }

  /**
   * Leave sheet or session via an in-app button (X / Cancel / Finish).
   * Keeps the single sentinel armed without calling async history.back(), preventing race conditions.
   * @param {'idle' | 'session'} targetState
   */
  leaveTo(targetState = 'idle') {
    this.state = targetState;
    this._armSentinel();
  }

  _handlePopState() {
    this._clearRearmTimer();
    this._hasSentinel = false;

    if (this.state === 'sheet') {
      this.state = 'idle';
      this.handlers.onCloseSheet?.();
      this._armSentinel();
      return;
    }

    if (this.state === 'session') {
      this.handlers.onPauseSession?.();
      this._armSentinel();
      return;
    }

    // Root idle screen: browser just popped back to entry 0.
    // Leaving sentinel unarmed for 2s allows a second swipe to exit natively; otherwise re-arm.
    this.handlers.onShowToast?.('Swipe back again to exit');
    this._rearmTimer = window.setTimeout(() => {
      this._rearmTimer = null;
      if (this.state === 'idle' && !this._hasSentinel) {
        this._armSentinel();
      }
    }, 2000);
  }

  _handleVisibilityChange() {
    if (document.hidden && this.state === 'session') {
      this.handlers.onPauseSession?.();
    }
  }

  _handlePageHide() {
    this._clearRearmTimer();
    this.handlers.onPageHideCleanup?.();
  }
}
