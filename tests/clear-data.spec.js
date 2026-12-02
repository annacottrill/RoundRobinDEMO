const { test, expect } = require('./fixtures');
const { openApp, navTo, seedEvent } = require('./helpers');

test.describe('Clear All Data', () => {
    test.beforeEach(async ({ page }) => {
        await openApp(page);
        await seedEvent(page, { name: 'Doomed', headers: ['H'], heelers: ['L'] });
        await navTo(page, 'ropers');
        await navTo(page, 'home');
        await expect(page.locator('#stat-ropers')).toHaveText('2');
    });

    test('confirm stays disabled until DELETE is typed exactly', async ({ page }) => {
        await page.locator('#sidebar').getByRole('button', { name: 'Clear All Data' }).click();
        const modal = page.locator('#clear-data-modal');
        const confirmBtn = page.locator('#clear-data-modal-confirm');
        await expect(modal).toBeVisible();
        await expect(confirmBtn).toBeDisabled();

        await page.locator('#clear-data-confirm-input').fill('delete');
        await expect(confirmBtn).toBeDisabled();

        await page.locator('#clear-data-confirm-input').fill('DELETE');
        await expect(confirmBtn).toBeEnabled();
    });

    test('cancel keeps the data', async ({ page }) => {
        await page.locator('#sidebar').getByRole('button', { name: 'Clear All Data' }).click();
        await page.locator('#clear-data-modal-cancel').click();
        await expect(page.locator('#clear-data-modal')).toBeHidden();
        await expect(page.locator('#stat-ropers')).toHaveText('2');
    });

    test('wipes ropers, events and runs', async ({ page }) => {
        await page.locator('#sidebar').getByRole('button', { name: 'Clear All Data' }).click();
        await page.locator('#clear-data-confirm-input').fill('DELETE');
        await page.locator('#clear-data-modal-confirm').click();

        await expect(page.locator('#stat-ropers')).toHaveText('0');
        await expect(page.locator('#stat-events')).toHaveText('0');
        await expect(page.locator('#stat-runs')).toHaveText('0');
        await expect(page.locator('#recent-events')).toContainText('No events yet');
    });
});
