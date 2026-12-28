import { useEffect, type RefObject } from 'react';

let openModalCount = 0;
let savedBodyOverflow = '';
let savedHtmlOverflow = '';
let savedBodyPaddingRight = '';

function lockPageScroll() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (openModalCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    savedHtmlOverflow = document.documentElement.style.overflow;
    savedBodyPaddingRight = document.body.style.paddingRight;

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
  }
  openModalCount += 1;
}

function unlockPageScroll() {
  if (typeof document === 'undefined') return;
  openModalCount = Math.max(0, openModalCount - 1);
  if (openModalCount === 0) {
    document.documentElement.style.overflow = savedHtmlOverflow;
    document.body.style.overflow = savedBodyOverflow;
    document.body.style.paddingRight = savedBodyPaddingRight;
  }
}

/**
 * Shared modal lifecycle manager:
 * - Reference-counted body/html scroll lock (safe for nested modals, e.g. detail -> share)
 * - Compensates scrollbar width to prevent horizontal layout jump
 * - Closes on Escape key
 * - Resets the modal's inner scroll container to top when opened or switched to a new item
 */
export function useModalBehavior({
  isOpen,
  onClose,
  scrollContainerRef,
  resetKey,
}: {
  isOpen: boolean;
  onClose: () => void;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  resetKey?: string | number | null;
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    lockPageScroll();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      unlockPageScroll();
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && scrollContainerRef?.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [isOpen, resetKey, scrollContainerRef]);
}
