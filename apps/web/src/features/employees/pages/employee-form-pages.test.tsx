import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { problem, requests } from '@/test/fake-api';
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
