import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

/** Calls `onArrow` for the left and right arrow keys while this screen is in front, unless you're typing or a panel is open. */
export function useArrowKeys(onArrow: (dir: 'left' | 'right') => void) {
  const latest = useRef(onArrow);
  useEffect(() => {
    latest.current = onArrow;
  });
  useFocusEffect(
    useCallback(() => {
      const onKey = (e: KeyboardEvent) => {
        if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '') || document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        latest.current(e.key === 'ArrowLeft' ? 'left' : 'right');
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, []),
  );
}
