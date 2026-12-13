import { useEffect, type Dispatch, type SetStateAction } from 'react';

export function usePaletteHotkey(setPaletteOpen: Dispatch<SetStateAction<boolean>>, setMobileSidebarOpen: Dispatch<SetStateAction<boolean>>) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.isComposing || event.keyCode === 229) {
        return;
      }

      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') {
        return;
      }

      event.preventDefault();
      setMobileSidebarOpen(false);
      setPaletteOpen((prev) => !prev);
    }

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setPaletteOpen, setMobileSidebarOpen]);
}
