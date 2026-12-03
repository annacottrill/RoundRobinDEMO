const { test, expect } = require('./fixtures');
const { openApp, navTo, seedEvent, confirmModal, toast, runCards, selectEvent, openRun } = require('./helpers');

test.describe('Record Runs (time events)', () => {
    test.beforeEach(async ({ page }) => {
        await openApp(page);
        await seedEvent(page, {
            name: 'Saturday Roping',
            headers: ['Header A', 'Header B'],
            heelers: ['Heeler X', 'Heeler Y'],
        });
        await navTo(page, 'record');
        await selectEvent(page, 'record-event-select', 'Saturday Roping');
        await expect(runCards(page)).toHaveCount(4);
    });

    test('lists every team in run order with progress at 0', async ({ page }) => {
        await expect(page.locator('#record-progress')).toContainText('0 of 4 runs recorded');
        await expect(runCards(page).nth(0)).toContainText(/#1\s*Header A\s*&\s*Heeler X/);
        await expect(runCards(page).nth(3)).toContainText(/#4\s*Header B\s*&\s*Heeler X/);
    });

    test('records a time with a penalty added', async ({ page }) => {
        const card = runCards(page).first();
        await card.locator('input[id^="raw-time-"]').fill('5.5');
        await card.getByText('One Leg (+5s)').click();

        // Live final-time preview
        await expect(card.locator('[id^="final-time-value-"]')).toHaveText('10.50');

        await card.getByRole('button', { name: 'Record' }).click();
        await expect(toast(page, 'Time recorded successfully!')).toBeVisible();

        const recorded = runCards(page).first();
        await expect(recorded).toContainText('Final Time: 10.50s');
        await expect(recorded).toContainText('Raw: 5.50s | +5s One Leg');
        await expect(page.locator('#record-progress')).toContainText('1 of 4 runs recorded');
    });

    test('rejects an empty or zero time', async ({ page }) => {
        const card = runCards(page).first();
        await card.getByRole('button', { name: 'Record' }).click();
        await expect(toast(page, 'Please enter a valid raw time')).toBeVisible();

        await card.locator('input[id^="raw-time-"]').fill('0');
        await card.getByRole('button', { name: 'Record' }).click();
        await expect(page.locator('#record-progress')).toContainText('0 of 4 runs recorded');
    });

    test('records a No Time straight away, with no confirmation', async ({ page }) => {
        await openRun(page, 1);
        await runCards(page).nth(1).getByRole('button', { name: 'No Time' }).click();
        await expect(toast(page, 'No Time recorded')).toBeVisible();
        await expect(confirmModal(page).modal).toBeHidden();

        await expect(runCards(page).nth(1)).toContainText('NT (No Time)');
        await expect(page.locator('#record-progress')).toContainText('1 of 4 runs recorded');
    });

    test('changing a recorded time to No Time asks first, and Keep Editing leaves it unchanged', async ({ page }) => {
        const card = runCards(page).first();
        await card.locator('input[id^="raw-time-"]').fill('7.25');
        await card.getByRole('button', { name: 'Record' }).click();
        await runCards(page).first().getByRole('button', { name: 'Edit' }).click();
        await runCards(page).first().getByRole('button', { name: 'No Time' }).click();

        const dialog = confirmModal(page);
        await expect(dialog.modal).toContainText('Change this run to No Time');
        await expect(dialog.modal.getByRole('button', { name: 'Change to No Time' })).toBeVisible();
        await dialog.cancel();
        await runCards(page).first().getByRole('button', { name: 'Cancel' }).click();
        await expect(runCards(page).first()).toContainText('Final Time: 7.25s');

        await runCards(page).first().getByRole('button', { name: 'Edit' }).click();
        await runCards(page).first().getByRole('button', { name: 'No Time' }).click();
        await dialog.confirm();
        await expect(runCards(page).first()).toContainText('NT (No Time)');
    });

    test('edits a recorded time', async ({ page }) => {
        const card = runCards(page).first();
        await card.locator('input[id^="raw-time-"]').fill('7.25');
        await card.getByRole('button', { name: 'Record' }).click();
        await expect(runCards(page).first()).toContainText('Final Time: 7.25s');

        await runCards(page).first().getByRole('button', { name: 'Edit' }).click();
        const editing = runCards(page).first();
        await expect(editing.locator('input[id^="raw-time-"]')).toHaveValue('7.25');
        await editing.locator('input[id^="raw-time-"]').fill('6.1');
        await editing.getByRole('button', { name: 'Save' }).click();

        await expect(runCards(page).first()).toContainText('Final Time: 6.10s');
    });

    test('marking a run for rerun clears its time', async ({ page }) => {
        const card = runCards(page).first();
        await card.locator('input[id^="raw-time-"]').fill('8');
        await card.getByRole('button', { name: 'Record' }).click();
        await runCards(page).first().getByRole('button', { name: 'Rerun' }).click();
        await confirmModal(page).confirm();

        await expect(toast(page, 'Run marked for rerun')).toBeVisible();
        await expect(runCards(page).first()).toContainText('Needs time entry');
        await expect(page.locator('#record-progress')).toContainText('0 of 4 runs recorded');
    });

    test('View Results opens straight away, with no warning, while runs are still missing', async ({ page }) => {
        const card = runCards(page).first();
        await card.locator('input[id^="raw-time-"]').fill('6');
        await card.getByRole('button', { name: 'Record' }).click();
        await expect(page.locator('#record-progress')).toContainText('1 of 4 runs recorded');

        await page.locator('#see-results-btn').click();
        await expect(page.locator('#page-results')).toHaveClass(/active/);
        await expect(confirmModal(page).modal).toBeHidden();
        await expect(page.locator('#results-event-select option:checked')).toContainText('Saturday Roping');
        // The Results page still says the results are incomplete
        await expect(page.locator('#results-container')).toContainText('Preliminary Results');
        await expect(page.locator('#results-container')).toContainText('1 of 4 runs recorded');
    });
});
