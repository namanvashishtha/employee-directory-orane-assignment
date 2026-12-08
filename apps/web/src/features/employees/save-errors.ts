import { toast } from 'sonner';
import { ApiError, errorMessage } from '@/lib/api-client';
import type { EmployeeFormResult } from './components/employee-form';

/**
 * Validation (400) and duplicate (409) errors go back to the form so they show under
 * the right fields; anything else (network, 500) becomes a toast.
 */
export function handleSaveError(error: unknown, title: string): EmployeeFormResult {
  if (error instanceof ApiError && error.fieldErrors.length > 0) {
    toast.error(title, { description: 'Please fix the highlighted fields and try again.' });
    return { fieldErrors: error.fieldErrors };
  }
  toast.error(title, { description: errorMessage(error) });
}
