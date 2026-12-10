import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { addEmployees, problem, requests } from '@/test/fake-api';
import { renderApp } from '@/test/render-app';
import { server } from '@/test/server';

const rowOf = (name: string) => screen.getByText(name).closest('tr')!;

describe('Employee list', () => {
  it('shows employees with visually distinct Active and Inactive statuses', async () => {
    renderApp('/employees');

    expect(await screen.findByText('Aarav Sharma')).toBeInTheDocument();
    expect(within(rowOf('Aarav Sharma')).getByText('Active')).toBeInTheDocument();
    expect(within(rowOf('Rohan Mehta')).getByText('Inactive')).toBeInTheDocument();
    // Inactive employees cannot be deactivated again.
    expect(within(rowOf('Rohan Mehta')).queryByRole('button', { name: /deactivate/i })).toBeNull();
    // Directory-wide summary tiles.
    expect(await screen.findByText('Total employees')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText('Total employees').nextElementSibling).toHaveTextContent('3'),
    );
  });

  it('debounces the search box into the URL and filters the list', async () => {
    const { user, router } = renderApp('/employees');
    await screen.findByText('Aarav Sharma');

    await user.type(screen.getByRole('searchbox', { name: /search employees/i }), 'priya');

    await waitFor(() => expect(router.state.location.search).toBe('?search=priya'));
    await waitFor(() => expect(screen.queryByText('Aarav Sharma')).toBeNull());
    expect(screen.getByText('Priya Patel')).toBeInTheDocument();
  });

  it('shows a clear empty state when nothing matches, and can clear the filters', async () => {
    const { user, router } = renderApp('/employees?search=nobody&status=ACTIVE');

    expect(await screen.findByText('No employees match your filters')).toBeInTheDocument();
    const clearButtons = screen.getAllByRole('button', { name: /clear filters/i });
    await user.click(clearButtons[clearButtons.length - 1]!);

    expect(await screen.findByText('Aarav Sharma')).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('searchbox', { name: /search employees/i })).toHaveValue('');
  });

  it('requires confirmation before deactivating, then reflects the change', async () => {
    const { user } = renderApp('/employees');
    await screen.findByText('Aarav Sharma');

    await user.click(screen.getByRole('button', { name: 'Deactivate Aarav Sharma' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Deactivate employee?' });
    expect(dialog).toHaveTextContent('Aarav Sharma (EMP001) will be marked as inactive');
    expect(requests).toHaveLength(0); // nothing happens until confirmed

    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));

    expect(await screen.findByText('Aarav Sharma was deactivated')).toBeInTheDocument();
    expect(requests).toEqual([{ method: 'POST', path: '/employees/1/deactivate' }]);
    await waitFor(() =>
      expect(within(rowOf('Aarav Sharma')).getByText('Inactive')).toBeInTheDocument(),
    );
  });

  it('cancelling the confirmation leaves the employee untouched', async () => {
    const { user } = renderApp('/employees');
    await screen.findByText('Aarav Sharma');

    await user.click(screen.getByRole('button', { name: 'Deactivate Aarav Sharma' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(requests).toHaveLength(0);
  });

  it('lets the user choose how many rows a page shows (kept in the URL)', async () => {
    addEmployees(30); // 33 in total
    const { user, router } = renderApp('/employees?page=2');
    expect(await screen.findByText(/Page 2 of 4/)).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Rows per page' }), '25');

    // A new page size starts again from page 1.
    await waitFor(() => expect(router.state.location.search).toBe('?pageSize=25'));
    expect(await screen.findByText(/Page 1 of 2/)).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(26); // header + 25

    await user.selectOptions(screen.getByRole('combobox', { name: 'Rows per page' }), '10');
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('exports what the list shows: same search, filters and sort, every page', async () => {
    renderApp('/employees?search=priya&status=ACTIVE&sort=email&order=desc&page=2');

    const link = await screen.findByRole('link', { name: /export csv/i });
    expect(link).toHaveAttribute(
      'href',
      '/api/v1/employees/export?search=priya&status=ACTIVE&sort=email&order=desc',
    );
    expect(link).toHaveAttribute('download');
  });

  it('shows an error state with a retry button when the API fails', async () => {
    server.use(
      http.get('*/api/v1/employees', () => problem(500, 'INTERNAL_ERROR', 'Database unavailable')),
    );
    renderApp('/employees');

    expect(await screen.findByText("Couldn't load employees")).toBeInTheDocument();
    expect(screen.getByText('Database unavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});
