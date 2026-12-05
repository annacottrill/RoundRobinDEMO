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

        const teams = page.locator('#pairings-list > div');
        await expect(teams).toHaveCount(4);
        // The draw order is shuffled, so check its shape: headers keep the same order in
        // both rounds, heelers rotate, and every header ropes with every heeler once.
        const pairs = (await teams.allInnerTexts()).map((t) => t.match(/(Header \w)\s*&\s*(Heeler \w)/).slice(1));
        expect([pairs[2][0], pairs[3][0]]).toEqual([pairs[0][0], pairs[1][0]]);
        expect(new Set(pairs.slice(0, 2).map((p) => p[1])).size).toBe(2);
        expect([pairs[2][1], pairs[3][1]]).toEqual([pairs[1][1], pairs[0][1]]);
        expect(new Set(pairs.map((p) => p.join('/'))).size).toBe(4);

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

        const teams = page.locator('#pairings-list > div');
        await expect(teams).toHaveCount(6);
        const pairs = (await teams.allInnerTexts()).map((t) => {
            const [, header, heeler] = t.match(/(Header \w)\s*&\s*(Heeler \w)/);
            return `${header}/${heeler}`;
        });
        expect(new Set(pairs).size).toBe(6);
    });

    test('shuffles headers and heelers so the same ropers do not always go first', async ({ page }) => {
        const result = await page.evaluate(() => {
            const headers = ['H1', 'H2', 'H3', 'H4'].map((id) => ({ id }));
            const heelers = ['L1', 'L2', 'L3', 'L4', 'L5'].map((id) => ({ id }));
            const firstHeaders = new Set(), firstHeelers = new Set();
            let allValid = true;
            for (let i = 0; i < 40; i++) {
                const p = window.app.generateRoundRobinPairings(headers, heelers);
                firstHeaders.add(p[0].headerId);
                firstHeelers.add(p[0].heelerId);
                const unique = new Set(p.map((x) => `${x.headerId}/${x.heelerId}`));
                const rounds = p.map((x) => x.round).join(',');
                // Every pair exactly once, runs numbered 1..20, headers in the same order every round
                const order = p.slice(0, 4).map((x) => x.headerId).join();
                const sameOrder = [0, 4, 8, 12, 16].every((s) => p.slice(s, s + 4).map((x) => x.headerId).join() === order);
                allValid &&= p.length === 20 && unique.size === 20 && sameOrder
                    && rounds === Array.from({ length: 20 }, (_, k) => k + 1).join(',');
            }
            const fixed = window.app.generateRoundRobinPairings(headers, heelers, { shuffle: false })[0];
            return {
                allValid, firstHeaders: firstHeaders.size, firstHeelers: firstHeelers.size,
                inputsUnchanged: headers.map((h) => h.id).join() === 'H1,H2,H3,H4' && heelers[0].id === 'L1',
                fixed: `${fixed.headerId}/${fixed.heelerId}`,
            };
        });
        expect(result.allValid).toBe(true);
        expect(result.firstHeaders).toBeGreaterThan(1);
        expect(result.firstHeelers).toBeGreaterThan(1);
        expect(result.inputsUnchanged).toBe(true);
        expect(result.fixed).toBe('H1/L1');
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
