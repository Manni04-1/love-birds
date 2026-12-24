import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

const images = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/'));
const carriesFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

/**
 * While this screen is in front, photos dragged onto the window or pasted with Ctrl+V go to `onPhotos`.
 * Returns whether something is being dragged over the window right now.
 */
export function useDropPhotos(onPhotos: (files: Blob[]) => void): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(onPhotos);
  useEffect(() => {
    latest.current = onPhotos;
  });

  useFocusEffect(
    useCallback(() => {
      let leaving: ReturnType<typeof setTimeout> | undefined;
      const onOver = (e: DragEvent) => {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        setOver(true);
        // Dragging keeps firing this, so once it stops the photo has left the window.
        clearTimeout(leaving);
        leaving = setTimeout(() => setOver(false), 250);
      };
      const onDrop = (e: DragEvent) => {
        if (!carriesFiles(e)) return;
        // Without this the browser would leave Love Birds and open the file.
        e.preventDefault();
        clearTimeout(leaving);
        setOver(false);
        const files = images(e.dataTransfer);
        if (files.length) latest.current(files);
      };
      const onPaste = (e: ClipboardEvent) => {
        const files = images(e.clipboardData);
        // Copied from Word or a web page, text often brings a picture of itself along: the text is what was meant.
        if (!files.length || e.clipboardData?.getData('text/plain')) return;
        e.preventDefault();
        latest.current(files);
      };
      window.addEventListener('dragover', onOver);
      window.addEventListener('drop', onDrop);
      window.addEventListener('paste', onPaste);
      return () => {
        clearTimeout(leaving);
        setOver(false);
        window.removeEventListener('dragover', onOver);
        window.removeEventListener('drop', onDrop);
        window.removeEventListener('paste', onPaste);
      };
    }, []),
  );
  return over;
}
