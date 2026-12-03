const { test, expect } = require('./fixtures');
const { openApp, navTo, seedRopers, seedEvent, toast, runCards, selectEvent } = require('./helpers');

/** Checkbox for a roper in the Create Event selection lists. */
function roperCheckbox(page, name) {
    return page
        .locator('#event-headers-selection label, #event-heelers-selection label')
        .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) })
        .locator('input[type="checkbox"]');
}

test.describe('Manage Events', () => {
    test.beforeEach(async ({ page }) => {
        await openApp(page);
        await seedRopers(page, [
            { name: 'Header A', position: 'header' },
            { name: 'Header B', position: 'header' },
            { name: 'Heeler X', position: 'heeler' },
            { name: 'Heeler Y', position: 'heeler' },
        ]);
        await navTo(page, 'events');
    });

    test('defaults the date to today', async ({ page }) => {
        const today = await page.evaluate(() => window.app.getTodayDate());
        await expect(page.locator('#event-date')).toHaveValue(today);
    });

    test('splits ropers into header and heeler lists', async ({ page }) => {
        await expect(page.locator('#event-headers-selection .event-header-checkbox')).toHaveCount(2);
        await expect(page.locator('#event-heelers-selection .event-heeler-checkbox')).toHaveCount(2);
    });

    test('selected counters update, including Select All', async ({ page }) => {
        await roperCheckbox(page, 'Header A').check();
        await expect(page.locator('#header-count')).toHaveText('1 selected');

        await page.locator('#select-all-heelers').check();
        await expect(page.locator('#heeler-count')).toHaveText('2 selected');
    });

    test('generates round robin pairings with rotating heelers', async ({ page }) => {
        await page.locator('#event-name').fill('Spring Classic');
        await page.locator('#select-all-headers').check();
        await page.locator('#select-all-heelers').check();
        await page.getByRole('button', { name: 'Generate Event' }).click();

        await expect(toast(page, 'Event "Spring Classic" created with 4 teams!')).toBeVisible();

        const teams = page.locator('#pairings-list > tr');
        await expect(teams).toHaveCount(4);
        await expect(page.locator('#pairings-count')).toHaveText('4 teams');
        // Headers stay in order, heelers rotate each round. Columns: Run, Header, Heeler, Round.
        const rows = await teams.evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((td) => td.textContent.trim())));
        expect(rows).toEqual([
            ['1', 'Header A', 'Heeler X', '1'],
            ['2', 'Header B', 'Heeler Y', '2'],
            ['3', 'Header A', 'Heeler Y', '3'],
            ['4', 'Header B', 'Heeler X', '4'],
        ]);
        // Round numbers come straight from the stored pairings
        const stored = await page.evaluate(async () => (await window.db.events.toArray())[0].pairings.map((p) => String(p.round)));
        expect(rows.map((r) => r[3])).toEqual(stored);

        // Form resets after creating
        await expect(page.locator('#event-name')).toHaveValue('');
        await expect(page.locator('#header-count')).toHaveText('0 selected');

        // New event shows up in the "manage existing" dropdown
        await expect(page.locator('#modify-event-select')).toContainText('Spring Classic');
    });

    test('every header ropes with every heeler exactly once (uneven counts)', async ({ page }) => {
        await seedRopers(page, [{ name: 'Header C', position: 'header' }]);
        await navTo(page, 'home');
        await navTo(page, 'events');

        await page.locator('#event-name').fill('Uneven');
        await page.locator('#select-all-headers').check();
        await page.locator('#select-all-heelers').check();
        await page.getByRole('button', { name: 'Generate Event' }).click();

        const teams = page.locator('#pairings-list > tr');
        await expect(teams).toHaveCount(6);
        const pairs = await teams.evaluateAll((trs) => trs.map((tr) => `${tr.cells[1].textContent.trim()}/${tr.cells[2].textContent.trim()}`));
        expect(new Set(pairs).size).toBe(6);
    });

    test('requires an event name', async ({ page }) => {
        await page.locator('#select-all-headers').check();
        await page.locator('#select-all-heelers').check();
        await page.getByRole('button', { name: 'Generate Event' }).click();

        // The native `required` check blocks the submit before the app's handler runs.
        expect(await page.locator('#event-name').evaluate((el) => el.validity.valueMissing)).toBe(true);
        await expect(page.locator('#pairings-section')).toBeHidden();
        expect(await page.evaluate(() => window.db.events.count())).toBe(0);
    });

    test('requires at least two ropers', async ({ page }) => {
        await page.locator('#event-name').fill('Too Small');
        await roperCheckbox(page, 'Header A').check();
        await page.getByRole('button', { name: 'Generate Event' }).click();
        await expect(toast(page, 'Please select at least 2 ropers')).toBeVisible();
    });

    test('requires at least one header and one heeler', async ({ page }) => {
        await page.locator('#event-name').fill('Headers Only');
        await page.locator('#select-all-headers').check();
        await page.getByRole('button', { name: 'Generate Event' }).click();
        await expect(toast(page, 'You need at least one header and one heeler')).toBeVisible();
    });

    test('header search keeps earlier selections', async ({ page }) => {
        await roperCheckbox(page, 'Header A').check();
        await page.locator('#event-headers-search').fill('B');
        await expect(page.locator('#event-headers-selection .event-header-checkbox')).toHaveCount(1);
        await page.locator('#event-headers-search').fill('');
        await expect(roperCheckbox(page, 'Header A')).toBeChecked();
    });

    test('points scoring reveals tracking options and hides penalties', async ({ page }) => {
        await expect(page.locator('#points-tracking-section')).toBeHidden();
        await expect(page.locator('#event-penalties-section')).toBeVisible();

        await page.locator('#create-event-form').getByText('Points', { exact: true }).click();
        await expect(page.locator('#points-tracking-section')).toBeVisible();
        await expect(page.locator('#event-penalties-section')).toBeHidden();
    });

    test('Begin Event opens Record Runs for the new event', async ({ page }) => {
        await page.locator('#event-name').fill('Kickoff');
        await page.locator('#select-all-headers').check();
        await page.locator('#select-all-heelers').check();
        await page.getByRole('button', { name: 'Generate Event' }).click();
        await page.locator('#begin-event-btn').click();

        await expect(page.locator('#page-record')).toHaveClass(/active/);
        await expect(page.locator('#record-event-select option:checked')).toContainText('Kickoff');
        await expect(runCards(page)).toHaveCount(4);
    });

    test('future events cannot be recorded yet', async ({ page }) => {
        await seedEvent(page, {
            name: 'Next Year',
            date: '2099-06-01',
            headers: ['Future H'],
            heelers: ['Future L'],
        });
        await navTo(page, 'record');
        await selectEvent(page, 'record-event-select', 'Next Year');
        await expect(page.locator('#record-teams-list')).toContainText('Event Not Started');
    });
});
