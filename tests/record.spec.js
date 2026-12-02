const { test, expect } = require('./fixtures');
const { openApp, navTo, seedEvent, confirmModal, toast, runCards, selectEvent } = require('./helpers');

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
        await expect(page.locator('#record-teams-list')).toContainText('0 of 4 runs completed');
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
        await expect(page.locator('#record-teams-list')).toContainText('1 of 4 runs completed');
    });

    test('rejects an empty or zero time', async ({ page }) => {
        const card = runCards(page).first();
        await card.getByRole('button', { name: 'Record' }).click();
        await expect(toast(page, 'Please enter a valid raw time')).toBeVisible();

        await card.locator('input[id^="raw-time-"]').fill('0');
        await card.getByRole('button', { name: 'Record' }).click();
        await expect(page.locator('#record-teams-list')).toContainText('0 of 4 runs completed');
    });

    test('records a No Time after confirming', async ({ page }) => {
        await runCards(page).nth(1).getByRole('button', { name: 'No Time' }).click();
        await expect(confirmModal(page).modal).toContainText('Record as No Time (NT)?');
        await confirmModal(page).confirm();

        await expect(runCards(page).nth(1)).toContainText('NT (No Time)');
        await expect(page.locator('#record-teams-list')).toContainText('1 of 4 runs completed');
    });

    test('cancelling No Time leaves the run open', async ({ page }) => {
        await runCards(page).nth(1).getByRole('button', { name: 'No Time' }).click();
        await confirmModal(page).cancel();
        await expect(runCards(page).nth(1).getByRole('button', { name: 'Record' })).toBeVisible();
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
        await expect(page.locator('#record-teams-list')).toContainText('0 of 4 runs completed');
    });

    test('See Results warns when runs are still missing', async ({ page }) => {
        const card = runCards(page).first();
        await card.locator('input[id^="raw-time-"]').fill('6');
        await card.getByRole('button', { name: 'Record' }).click();
        await expect(page.locator('#record-teams-list')).toContainText('1 of 4 runs completed');

        await page.locator('#see-results-btn').click();
        await expect(confirmModal(page).modal).toContainText('Only 1 of 4 times have been entered');
        await confirmModal(page).confirm();

        await expect(page.locator('#page-results')).toHaveClass(/active/);
        await expect(page.locator('#results-container')).toContainText('Not all times have been entered');
    });
});
