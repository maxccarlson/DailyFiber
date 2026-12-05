import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  );
  return nodes.filter(
    (el) =>
      !el.hasAttribute('disabled') &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.getClientRects().length > 0,
  );
}

/**
 * Manages modal/drawer keyboard & viewport ergonomics:
 * - Closes on `Escape`
 * - Traps `Tab` / `Shift+Tab` inside `dialogRef`
 * - Moves initial focus into the dialog (avoiding unsolicited mobile virtual keyboard popups)
 * - Locks `document.body` scroll while open and restores trigger focus on close
 */
export function useDialogFocus(
  dialogRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const dialogEl = dialogRef.current;
    if (!dialogEl) {
      return;
    }

    const previousFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (!dialogEl.contains(document.activeElement)) {
      const isCompactMobile =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(max-width: 767px)').matches;

      const autoFocusTarget = !isCompactMobile
        ? dialogEl.querySelector<HTMLElement>(
            '[data-autofocus="true"]:not([disabled])',
          )
        : null;

      if (autoFocusTarget) {
        autoFocusTarget.focus();
      } else {
        const firstButton = dialogEl.querySelector<HTMLElement>(
          'button:not([disabled])',
        );
        if (firstButton) {
          firstButton.focus();
        } else {
          dialogEl.focus();
        }
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') {
        return;
      }

      const currentDialog = dialogRef.current;
      if (!currentDialog) {
        return;
      }

      const focusable = getFocusableElements(currentDialog);
      if (focusable.length === 0) {
        event.preventDefault();
        currentDialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !currentDialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !currentDialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocused && previousFocused.isConnected) {
        previousFocused.focus({ preventScroll: true });
      }
    };
  }, [dialogRef]);
}
