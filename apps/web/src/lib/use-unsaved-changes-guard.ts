import { useEffect } from 'react';
import { useBlocker, type Blocker } from 'react-router';

/**
 * Asks before leaving a page with unsaved changes.
 *
 * - In-app navigation (links, Back, Cancel, the browser's back button) is held by a router
 *   blocker until the user confirms; render the returned blocker with UnsavedChangesDialog.
 * - Closing or reloading the tab triggers the browser's own "Leave site?" prompt (browsers
 *   do not allow a custom dialog there).
 */
export function useUnsavedChangesGuard(hasUnsavedChanges: boolean): Blocker {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasUnsavedChanges && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedChanges]);

  return blocker;
}
