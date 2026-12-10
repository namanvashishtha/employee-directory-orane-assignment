import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { addEvent, problem, requests } from '@/test/fake-api';
import { renderApp } from '@/test/render-app';
import { server } from '@/test/server';

const field = (label: RegExp) => screen.getByLabelText(label);

describe('Add employee', () => {
  it('shows a readable message for every missing required field', async () => {
    const { user } = renderApp('/employees/new');
    await user.click(await screen.findByRole('button', { name: 'Add employee' }));

    expect(await screen.findByText('Employee ID is required')).toBeInTheDocument();
    expect(screen.getByText('First name is required')).toBeInTheDocument();
    expect(screen.getByText('Last name is required')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Department is required')).toBeInTheDocument();
    expect(field(/^Employee ID/)).toHaveFocus();
    expect(requests).toHaveLength(0); // invalid forms never reach the API
  });

  it('validates email format before submitting', async () => {
    const { user } = renderApp('/employees/new');
    await user.type(await screen.findByLabelText(/^Email/), 'not-an-email');
    await user.tab();

    expect(field(/^Email/)).toHaveAccessibleDescription('Enter a valid email address');
    expect(field(/^Email/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a server-side duplicate error under the matching field', async () => {
    const { user } = renderApp('/employees/new');
    await user.type(await screen.findByLabelText(/^Employee ID/), 'EMP050');
    await user.type(field(/^First name/), 'Another');
    await user.type(field(/^Last name/), 'Aarav');
    await user.type(field(/^Email/), 'Aarav.Sharma@example.com');
    await user.selectOptions(field(/^Department/), 'Engineering');
    await user.click(screen.getByRole('button', { name: 'Add employee' }));

    await waitFor(() =>
      expect(field(/^Email/)).toHaveAccessibleDescription(
        'An employee with this email already exists',
      ),
    );
    expect(field(/^Email/)).toHaveFocus();
    // The form sent normalised values (same schema as the API).
    expect(requests[0]?.body).toMatchObject({
      employeeId: 'EMP050',
      email: 'aarav.sharma@example.com',
    });
  });

  it('returns to the list after a successful save, which shows the new employee', async () => {
    const { user, router } = renderApp('/employees/new');
    await user.type(await screen.findByLabelText(/^Employee ID/), 'EMP050');
    await user.type(field(/^First name/), 'Meera');
    await user.type(field(/^Last name/), 'Joshi');
    await user.type(field(/^Email/), 'meera@example.com');
    await user.selectOptions(field(/^Department/), 'Finance');
    await user.click(screen.getByRole('button', { name: 'Add employee' }));

    expect(await screen.findByText('Meera Joshi was added')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/employees');
    expect(await screen.findByRole('cell', { name: 'Meera Joshi' })).toBeInTheDocument();
  });
});

describe('Edit employee', () => {
  it('keeps Employee ID read-only and Save disabled until something changes', async () => {
    renderApp('/employees/1/edit');
    expect(await screen.findByLabelText(/^Employee ID/)).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('asks for confirmation when the status is changed to Inactive', async () => {
    const { user } = renderApp('/employees/1/edit');
    await user.selectOptions(await screen.findByLabelText(/^Status/), 'INACTIVE');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Deactivate employee?' });
    expect(requests).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Save and deactivate' }));
    expect(await screen.findByText('Aarav Sharma was updated')).toBeInTheDocument();
    expect(requests[0]).toMatchObject({
      method: 'PUT',
      path: '/employees/1',
      body: { status: 'INACTIVE', version: 1 },
    });
    expect(requests[0]?.body).not.toHaveProperty('employeeId');
  });

  it('explains a concurrent edit (stale version) instead of overwriting it', async () => {
    server.use(
      http.put('*/api/v1/employees/:id', () =>
        problem(409, 'STALE_VERSION', 'This employee was changed by someone else.'),
      ),
    );
    const { user } = renderApp('/employees/1/edit');
    const lastName = await screen.findByLabelText(/^Last name/);
    await user.clear(lastName);
    await user.type(lastName, 'Verma');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText('Someone else changed this employee while you were editing.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reload latest version/i })).toBeInTheDocument();
  });

  it('shows a not-found state for an unknown employee', async () => {
    renderApp('/employees/999/edit');
    expect(await screen.findByText('Employee not found')).toBeInTheDocument();
  });
});

describe('Unsaved changes', () => {
  it('asks before leaving a form with unsaved changes, and can keep editing', async () => {
    const { user, router } = renderApp('/employees/1/edit');
    const lastName = await screen.findByLabelText(/^Last name/);
    await user.clear(lastName);
    await user.type(lastName, 'Verma');

    await user.click(screen.getAllByRole('link', { name: 'Back to employees' })[0]!);
    const dialog = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(router.state.location.pathname).toBe('/employees/1/edit');
    expect(field(/^Last name/)).toHaveValue('Verma');
  });

  it('leaves without saving when the user discards the changes', async () => {
    const { user, router } = renderApp('/employees/new');
    await user.type(await screen.findByLabelText(/^First name/), 'Half-typed');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Discard unsaved changes?' });
    await user.click(within(dialog).getByRole('button', { name: 'Discard changes' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/employees'));
    expect(requests).toHaveLength(0);
  });

  it('does not ask when nothing changed', async () => {
    const { user, router } = renderApp('/employees/1/edit');
    await screen.findByLabelText(/^Last name/);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/employees'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('Employee history', () => {
  it('shows who changed what, and when, newest first', async () => {
    addEvent(1, {
      type: 'CREATED',
      actor: 'system:seed',
      changes: { firstName: { from: null, to: 'Aarav' } },
      occurredAt: '2025-04-15T10:00:00.000Z',
    });
    addEvent(1, {
      type: 'UPDATED',
      actor: 'priya.hr@example.com',
      changes: {
        lastName: { from: 'Verma', to: 'Sharma' },
        dateOfJoining: { from: '2025-04-01', to: '2025-04-15' },
      },
      occurredAt: '2025-05-02T09:30:00.000Z',
    });
    renderApp('/employees/1/edit');

    const history = await screen.findByRole('region', { name: 'History' });
    const items = await within(history).findAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Updated by priya.hr@example.com');
    // The arrow is visual only (aria-hidden); screen readers hear "changed to".
    expect(items[0]).toHaveTextContent(/Last name: Verma\W*changed to Sharma/);
    expect(items[0]).toHaveTextContent(/Date of joining: 01 Apr 2025\W*changed to 15 Apr 2025/);
    expect(within(history).getByText('Added to the directory')).toBeInTheDocument();
    expect(within(history).queryByText(/before the audit trail/)).toBeNull();
  });

  it('says so when the record predates the audit trail', async () => {
    renderApp('/employees/1/edit');
    const history = await screen.findByRole('region', { name: 'History' });
    expect(await within(history).findByText(/No changes recorded yet/)).toBeInTheDocument();
  });
});

describe('Deactivate from the edit page', () => {
  it('confirms, deactivates and returns to the list', async () => {
    const { user, router } = renderApp('/employees/1/edit');
    await user.click(await screen.findByRole('button', { name: 'Deactivate employee' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Deactivate employee?' });
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));

    expect(await screen.findByText('Aarav Sharma was deactivated')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/employees'));
  });
});
