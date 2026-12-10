import type { Blocker } from 'react-router';
import { ConfirmDialog } from './ui/confirm-dialog';

/** The confirmation for a navigation held by useUnsavedChangesGuard. */
export function UnsavedChangesDialog({ blocker }: { blocker: Blocker }) {
  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked') blocker.reset();
      }}
      title="Discard unsaved changes?"
      description={
        <p>You have changes on this page that have not been saved. If you leave, they are lost.</p>
      }
      cancelLabel="Keep editing"
      confirmLabel="Discard changes"
      onConfirm={() => {
        if (blocker.state === 'blocked') blocker.proceed();
      }}
    />
  );
}
