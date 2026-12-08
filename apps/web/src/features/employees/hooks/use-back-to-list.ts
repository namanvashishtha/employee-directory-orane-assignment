import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';

/**
 * The list passes its query string (search, filters, page) when opening a form, so
 * Cancel/Save return the user to exactly the list view they came from.
 */
export function useBackToList() {
  const navigate = useNavigate();
  const location = useLocation();
  const listSearch = (location.state as { listSearch?: string } | null)?.listSearch ?? '';
  const listHref = `/employees${listSearch}`;
  const goBack = useCallback(() => navigate(listHref), [navigate, listHref]);
  return { listHref, goBack };
}
