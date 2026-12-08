import { expect, test } from '@playwright/test';

test.describe('Employee Directory', () => {
  test('add, find, edit and deactivate an employee', async ({ page }) => {
    // Unique per run so the test can be repeated against the same database.
    const employeeId = `EMP${Date.now().toString().slice(-6)}`;
    const email = `e2e.${employeeId.toLowerCase()}@example.com`;

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Employees' })).toBeVisible();

    // Add
    await page.getByRole('main').getByRole('link', { name: 'Add employee' }).click();
    await page.getByLabel(/^Employee ID/).fill(employeeId);
    await page.getByLabel(/^First name/).fill('Esha');
    await page.getByLabel(/^Last name/).fill('Endtoend');
    await page.getByLabel(/^Email/).fill(email);
    await page.getByLabel(/^Department/).selectOption({ label: 'Engineering' });
    await page.getByRole('button', { name: 'Add employee' }).click();
    await expect(page.getByText('Esha Endtoend was added')).toBeVisible();

    // Find
    await page.getByRole('searchbox', { name: /search employees/i }).fill(employeeId);
    await expect(page).toHaveURL(new RegExp(`search=${employeeId}`));
    const row = page.getByRole('row', { name: new RegExp(employeeId) });
    await expect(row).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(2); // header + match

    // Edit, then come back to the same filtered list
    await row.getByRole('link', { name: 'Edit Esha Endtoend' }).click();
    await expect(page.getByLabel(/^Employee ID/)).toHaveAttribute('readonly', '');
    await page.getByLabel(/^Last name/).fill('Edited');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Esha Edited was updated')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`search=${employeeId}`));

    // Deactivate (with confirmation); the record stays
    await page.getByRole('button', { name: 'Deactivate Esha Edited' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Deactivate employee?' });
    await expect(dialog).toContainText(employeeId);
    await dialog.getByRole('button', { name: 'Deactivate' }).click();
    await expect(page.getByText('Esha Edited was deactivated')).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(employeeId) })).toContainText('Inactive');
  });

  test('rejects a duplicate email with a message on the field', async ({ page }) => {
    await page.goto('/employees/new');
    await page.getByLabel(/^Employee ID/).fill(`EMP${Date.now().toString().slice(-6)}`);
    await page.getByLabel(/^First name/).fill('Copy');
    await page.getByLabel(/^Last name/).fill('Cat');
    await page.getByLabel(/^Email/).fill('AARAV.SHARMA@example.com'); // seeded, different case
    await page.getByLabel(/^Department/).selectOption({ label: 'Sales' });
    await page.getByRole('button', { name: 'Add employee' }).click();

    await expect(page.getByLabel(/^Email/)).toHaveAccessibleDescription(
      'An employee with this email already exists',
    );
  });
});
