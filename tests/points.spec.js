const { test, expect } = require('./fixtures');
const { openApp, navTo, seedEvent, confirmModal, runCards, selectEvent } = require('./helpers');

test.describe('Points events', () => {
    test('together tracking: record points and No Score, then see points rankings', async ({ page }) => {
        await openApp(page);
        await seedEvent(page, {
            name: 'Points Night',
            headers: ['Header A'],
            heelers: ['Heeler X', 'Heeler Y'],
            scoringType: 'points',
            pointsTracking: 'together',
        });
        await navTo(page, 'record');
        await selectEvent(page, 'record-event-select', 'Points Night');

        await expect(page.locator('#record-scoring-mode')).toContainText('Points · Together');
        await expect(runCards(page)).toHaveCount(2);

        const first = runCards(page).first();
        await first.locator('input[id^="points-"]').fill('10');
        await first.getByRole('button', { name: 'Record' }).click();
        await expect(runCards(page).first()).toContainText('Points: 10');

        await runCards(page).nth(1).getByRole('button', { name: 'No Score' }).click();
        await expect(confirmModal(page).modal).toBeHidden(); // routine outcome, recorded straight away
        await expect(runCards(page).nth(1)).toContainText('NS (No Score)');

        await navTo(page, 'results');
        await selectEvent(page, 'results-event-select', 'Points Night');
        const container = page.locator('#results-container');
        await expect(container).toContainText('All scores recorded!');
        await expect(container.locator('thead').first()).toContainText('Scored');
        await expect(container.locator('thead').first()).toContainText('Total Pts');

        const heelerRows = container
            .locator('div', { has: page.getByRole('heading', { name: 'Heeler Rankings' }) })
            .last()
            .locator('tbody tr');
        await expect(heelerRows.nth(0)).toContainText('Heeler X');
        await expect(heelerRows.nth(1)).toContainText('Heeler Y');
    });

    test('separate tracking asks for header and heeler points', async ({ page }) => {
        await openApp(page);
        await seedEvent(page, {
            name: 'Split Points',
            headers: ['Header A'],
            heelers: ['Heeler X'],
            scoringType: 'points',
            pointsTracking: 'separate',
        });
        await navTo(page, 'record');
        await selectEvent(page, 'record-event-select', 'Split Points');
        await expect(page.locator('#record-scoring-mode')).toContainText('Points · Separate');

        const card = runCards(page).first();
        await card.locator('input[id^="header-points-"]').fill('4');
        await card.getByRole('button', { name: 'Record' }).click();
        // Heeler points missing -> validation error, nothing recorded
        await expect(page.locator('#record-progress')).toContainText('0 of 1 runs recorded');

        await card.locator('input[id^="heeler-points-"]').fill('6');
        await card.getByRole('button', { name: 'Record' }).click();
        await expect(page.locator('#record-progress')).toContainText('1 of 1 runs recorded');
    });
});
