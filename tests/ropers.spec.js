const { test, expect } = require('./fixtures');
const { openApp, navTo, seedRopers, seedEvent, confirmModal, toast } = require('./helpers');

/** A roper row in the Manage Ropers list. */
function roperRow(page, name) {
    return page.locator('#ropers-list > div').filter({ has: page.locator('h4', { hasText: new RegExp(`^${name}$`) }) });
}

async function addRoperViaForm(page, { name, position, skill }) {
    await page.locator('#roper-name').fill(name);
    await page.locator('#roper-position').selectOption(position);
    if (skill !== undefined) await page.locator('#roper-skill').fill(String(skill));
    await page.locator('#add-roper-form button[type="submit"]').click();
}

test.describe('Manage Ropers', () => {
    test.beforeEach(async ({ page }) => {
        await openApp(page, 'ropers');
    });

    test('shows the empty state', async ({ page }) => {
        await expect(page.locator('#ropers-list')).toContainText('No ropers added yet');
    });

    test('adds a roper and resets the form', async ({ page }) => {
        await addRoperViaForm(page, { name: 'Jake Thompson', position: 'header', skill: 8 });

        await expect(toast(page, 'Jake Thompson added successfully!')).toBeVisible();
        const row = roperRow(page, 'Jake Thompson');
        await expect(row).toContainText('Header');
        await expect(row).toContainText('Skill Level: 8/10');

        await expect(page.locator('#roper-name')).toHaveValue('');
        await expect(page.locator('#roper-skill')).toHaveValue('5');
    });

    test('lists ropers alphabetically', async ({ page }) => {
        await seedRopers(page, [
            { name: 'Zed', position: 'header' },
            { name: 'Amy', position: 'heeler' },
            { name: 'Mo', position: 'header' },
        ]);
        await navTo(page, 'home');
        await navTo(page, 'ropers');
        await expect(page.locator('#ropers-list h4')).toHaveText(['Amy', 'Mo', 'Zed']);
    });

    test('rejects a duplicate name in the same position (case-insensitive)', async ({ page }) => {
        await addRoperViaForm(page, { name: 'Sarah Martinez', position: 'heeler' });
        await expect(roperRow(page, 'Sarah Martinez')).toHaveCount(1);

        await addRoperViaForm(page, { name: 'sarah martinez', position: 'heeler' });
        await expect(toast(page, 'already exists')).toBeVisible();
        await expect(page.locator('#ropers-list h4')).toHaveCount(1);
    });

    test('allows the same name in a different position', async ({ page }) => {
        await addRoperViaForm(page, { name: 'Jordan Smith', position: 'header' });
        await expect(roperRow(page, 'Jordan Smith')).toHaveCount(1);
        await addRoperViaForm(page, { name: 'Jordan Smith', position: 'heeler' });
        await expect(roperRow(page, 'Jordan Smith')).toHaveCount(2);
    });

    test('edits a roper', async ({ page }) => {
        await addRoperViaForm(page, { name: 'Mike Rodriguez', position: 'header', skill: 7 });
        await roperRow(page, 'Mike Rodriguez').getByRole('button', { name: 'Edit' }).click();

        const editSection = page.locator('#edit-roper-section');
        await expect(editSection).toBeVisible();
        await expect(page.locator('#edit-roper-name')).toHaveValue('Mike Rodriguez');

        await page.locator('#edit-roper-name').fill('Michael Rodriguez');
        await page.locator('#edit-roper-position').selectOption('heeler');
        await page.locator('#edit-roper-skill').fill('9');
        await editSection.locator('button[type="submit"]').click();

        await expect(toast(page, 'Roper updated successfully!')).toBeVisible();
        await expect(editSection).toBeHidden();
        const row = roperRow(page, 'Michael Rodriguez');
        await expect(row).toContainText('Heeler');
        await expect(row).toContainText('Skill Level: 9/10');
        await expect(roperRow(page, 'Mike Rodriguez')).toHaveCount(0);
    });

    test('cancel hides the edit form without saving', async ({ page }) => {
        await addRoperViaForm(page, { name: 'Tom Wilson', position: 'header' });
        await roperRow(page, 'Tom Wilson').getByRole('button', { name: 'Edit' }).click();
        await page.locator('#edit-roper-name').fill('Changed');
        await page.locator('#edit-roper-section').getByRole('button', { name: 'Cancel' }).click();

        await expect(page.locator('#edit-roper-section')).toBeHidden();
        await expect(roperRow(page, 'Tom Wilson')).toHaveCount(1);
    });

    test('deletes a roper after confirming', async ({ page }) => {
        await addRoperViaForm(page, { name: 'Ryan Cooper', position: 'heeler' });
        await roperRow(page, 'Ryan Cooper').getByRole('button', { name: 'Delete' }).click();

        const dialog = confirmModal(page);
        await expect(dialog.modal).toBeVisible();
        await expect(dialog.modal).toContainText('Are you sure you want to delete Ryan Cooper?');
        await dialog.confirm();

        await expect(toast(page, 'Ryan Cooper deleted successfully')).toBeVisible();
        await expect(page.locator('#ropers-list')).toContainText('No ropers added yet');
    });

    test('cancelling delete keeps the roper', async ({ page }) => {
        await addRoperViaForm(page, { name: 'Alex Johnson', position: 'heeler' });
        await roperRow(page, 'Alex Johnson').getByRole('button', { name: 'Delete' }).click();
        await confirmModal(page).cancel();

        await expect(confirmModal(page).modal).toBeHidden();
        await expect(roperRow(page, 'Alex Johnson')).toHaveCount(1);
    });

    test('names with apostrophes, quotes or angle brackets can be shown, edited and deleted', async ({ page }) => {
        for (const name of ["Kelly O'Brien", 'Tex "Slick" <Jr>']) {
            await addRoperViaForm(page, { name, position: 'heeler' });
            await expect(page.locator('#ropers-list h4', { hasText: name })).toHaveText(name);
        }
        // Edit opens with the exact name
        await page.getByRole('button', { name: `Edit Tex "Slick" <Jr>` }).click();
        await expect(page.locator('#edit-roper-name')).toHaveValue('Tex "Slick" <Jr>');
        await page.locator('#edit-roper-section').getByRole('button', { name: 'Cancel' }).click();

        // Delete works (it used to break on the apostrophe)
        await page.getByRole('button', { name: "Delete Kelly O'Brien" }).click();
        await expect(confirmModal(page).modal).toContainText("Are you sure you want to delete Kelly O'Brien?");
        await confirmModal(page).confirm();
        await expect(toast(page, "Kelly O'Brien deleted successfully")).toBeVisible();
        await expect(page.locator('#ropers-list h4')).toHaveText(['Tex "Slick" <Jr>']);
    });

    test('warns when deleting a roper used in an event', async ({ page }) => {
        await seedEvent(page, { headers: ['Chris Baker'], heelers: ['David Lee'] });
        await navTo(page, 'home');
        await navTo(page, 'ropers');

        await roperRow(page, 'Chris Baker').getByRole('button', { name: 'Delete' }).click();
        await expect(confirmModal(page).modal).toContainText('Chris Baker is in 1 event');
    });

    test('search filters the list by name', async ({ page }) => {
        await seedRopers(page, [
            { name: 'Jake Thompson', position: 'header' },
            { name: 'Jordan Smith', position: 'header' },
            { name: 'Sarah Martinez', position: 'heeler' },
        ]);
        await navTo(page, 'home');
        await navTo(page, 'ropers');

        await page.locator('#ropers-search').fill('j');
        await expect(page.locator('#ropers-list h4')).toHaveText(['Jake Thompson', 'Jordan Smith']);

        await page.locator('#ropers-search').fill('nobody');
        await expect(page.locator('#ropers-list')).toContainText('No ropers match your search');
    });

    test('search is cleared when returning to the page', async ({ page }) => {
        await seedRopers(page, [
            { name: 'Jake Thompson', position: 'header' },
            { name: 'Sarah Martinez', position: 'heeler' },
        ]);
        await navTo(page, 'home');
        await navTo(page, 'ropers');
        await page.locator('#ropers-search').fill('jake');
        await expect(page.locator('#ropers-list h4')).toHaveCount(1);

        await navTo(page, 'home');
        await navTo(page, 'ropers');
        await expect(page.locator('#ropers-search')).toHaveValue('');
        await expect(page.locator('#ropers-list h4')).toHaveCount(2);
    });
});
