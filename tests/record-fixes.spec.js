// Regression tests for the Record Runs investigation fixes.
const { test, expect } = require('./fixtures');
const { openApp, seedEvent, runCards, confirmModal, toast, openRun } = require('./helpers');

async function openRecord(page, eventId) {
    await page.evaluate(() => window.router.navigate('record'));
    await page.waitForFunction(() => window.router.currentPage === 'record');
    await expect(page.locator(`#record-event-select option[value="${eventId}"]`)).toBeAttached();
    await page.locator('#record-event-select').selectOption(String(eventId));
    await expect(runCards(page).first()).toBeVisible();
}

const MODES = {
    time: {},
    together: { scoringType: 'points', pointsTracking: 'together' },
    separate: { scoringType: 'points', pointsTracking: 'separate' },
};

/** Type a result into card i without recording it. */
async function draft(page, mode, i, value) {
    const card = await openRun(page, i);
    if (mode === 'time') await card.locator('input[id^="raw-time-"]').fill(String(value));
    else if (mode === 'together') await card.locator('input[id^="points-"]').fill(String(value));
    else {
        await card.locator('input[id^="header-points-"]').fill(String(value));
        await card.locator('input[id^="heeler-points-"]').fill(String(value + 1));
    }
}
async function draftValues(page, mode, i) {
    const card = runCards(page).nth(i);
    return card.locator('input:not([type="checkbox"])').evaluateAll((els) => els.map((e) => e.value));
}

test.describe('Fix: Points Separate after another event', () => {
    test('the create form resets fully, so the next Points Separate event really is points', async ({ page }) => {
        await openApp(page);
        await page.evaluate(async () => {
            await window.dbHelpers.addRoper({ name: 'H1', position: 'header', skillLevel: 5 });
            await window.dbHelpers.addRoper({ name: 'L1', position: 'heeler', skillLevel: 5 });
        });
        await page.evaluate(() => window.router.navigate('events'));
        await page.waitForFunction(() => window.router.currentPage === 'events');
        const form = page.locator('#create-event-form');
        const create = async (name) => {
            await form.getByText('Points', { exact: true }).click();
            await form.getByText('Separate', { exact: true }).click();
            await page.locator('#event-name').fill(name);
            await page.locator('#select-all-headers').check();
            await page.locator('#select-all-heelers').check();
            await page.getByRole('button', { name: 'Generate Event' }).click();
            await expect(toast(page, `Event "${name}" created`)).toBeVisible();
        };
        await create('First');
        // After the reset the form is consistently back on Time
        await expect(page.locator('input[name="event-scoring-type"][value="time"]')).toBeChecked();
        await expect(page.locator('#points-tracking-section')).toBeHidden();
        await expect(page.locator('#event-penalties-section')).toBeVisible();

        await create('Second');
        const saved = await page.evaluate(async () => (await window.db.events.toArray()).find((e) => e.name === 'Second'));
        expect([saved.scoringType, saved.pointsTracking]).toEqual(['points', 'separate']);
        await page.locator('#begin-event-btn').click();
        await expect(runCards(page).first().locator('input[id^="header-points-"]')).toBeVisible();
        await expect(runCards(page).first().locator('input[id^="raw-time-"]')).toHaveCount(0);
        await expect(runCards(page).first().getByRole('button', { name: 'No Score' })).toBeVisible();
    });
});

test.describe('Fix: rerun confirmation for points runs', () => {
    for (const mode of ['together', 'separate']) {
        test(`points (${mode}): Rerun asks first, and cancelling keeps the score`, async ({ page }) => {
            await openApp(page);
            const id = await seedEvent(page, { name: 'P', headers: ['H1'], heelers: ['L1'], ...MODES[mode] });
            await openRecord(page, id);
            await draft(page, mode, 0, 4);
            await runCards(page).first().getByRole('button', { name: 'Record' }).click();
            await runCards(page).first().getByRole('button', { name: 'Rerun' }).click();

            const dialog = confirmModal(page);
            await expect(dialog.modal).toBeVisible();
            await expect(dialog.modal).toContainText('clear the existing score');
            await dialog.cancel();
            expect(await page.evaluate(() => window.db.runs.filter((r) => r.completed).count())).toBe(1);

            await runCards(page).first().getByRole('button', { name: 'Rerun' }).click();
            await dialog.confirm();
            await expect(toast(page, 'Run marked for rerun')).toBeVisible();
            expect(await page.evaluate(() => window.db.runs.filter((r) => r.completed).count())).toBe(0);
        });
    }

    test('time: Rerun still asks first, including for a No Time', async ({ page }) => {
        await openApp(page);
        const id = await seedEvent(page, { name: 'T', headers: ['H1'], heelers: ['L1'] });
        await openRecord(page, id);
        await runCards(page).first().getByRole('button', { name: 'No Time' }).click();
        await runCards(page).first().getByRole('button', { name: 'Rerun' }).click();
        await expect(confirmModal(page).modal).toContainText('clear the existing time');
    });
});

test.describe('Fix: unsaved entries survive other actions', () => {
    for (const mode of Object.keys(MODES)) {
        test(`${mode}: recording, No Time/Score, Edit, Cancel and Rerun keep drafts on other cards`, async ({ page }) => {
            await openApp(page);
            const id = await seedEvent(page, { name: 'D', headers: ['H1', 'H2'], heelers: ['L1', 'L2'], ...MODES[mode] });
            await openRecord(page, id);

            await draft(page, mode, 1, 8);
            await draft(page, mode, 2, 9);
            if (mode === 'time') await runCards(page).nth(2).locator('.rr-penalty').first().click();

            // Record card 0
            await draft(page, mode, 0, 7);
            await runCards(page).first().getByRole('button', { name: 'Record' }).click();
            await expect(runCards(page).first().getByRole('button', { name: 'Edit' })).toBeVisible();
            const expect1 = mode === 'separate' ? ['8', '9'] : ['8'];
            const expect2 = mode === 'separate' ? ['9', '10'] : ['9'];
            expect(await draftValues(page, mode, 1)).toEqual(expect1);
            expect(await draftValues(page, mode, 2)).toEqual(expect2);
            if (mode === 'time') {
                await expect(runCards(page).nth(2).locator('input.penalty-checkbox').first()).toBeChecked();
                await expect(page.locator(`#final-time-value-${await runCards(page).nth(2).locator('input[id^="raw-time-"]').getAttribute('id').then((x) => x.split('-').pop())}`)).toHaveText('14.00');
            }

            // No Time / No Score on card 3
            await openRun(page, 3);
            await runCards(page).nth(3).getByRole('button', { name: /No Time|No Score/ }).click();
            await expect(runCards(page).nth(3).getByRole('button', { name: 'Edit' })).toBeVisible();
            expect(await draftValues(page, mode, 1)).toEqual(expect1);

            // Edit card 0, then cancel
            await runCards(page).first().getByRole('button', { name: 'Edit' }).click();
            await expect(runCards(page).first().getByRole('button', { name: 'Cancel' })).toBeVisible();
            expect(await draftValues(page, mode, 1)).toEqual(expect1);
            const saved = mode === 'separate' ? ['7', '8'] : ['7'];
            expect(await draftValues(page, mode, 0)).toEqual(saved); // edit shows the saved value, not a stale draft
            await runCards(page).first().getByRole('button', { name: 'Cancel' }).click();
            expect(await draftValues(page, mode, 2)).toEqual(expect2);

            // Rerun card 3
            await runCards(page).nth(3).getByRole('button', { name: 'Rerun' }).click();
            await confirmModal(page).confirm();
            await expect(runCards(page).nth(3)).toHaveAttribute('data-status', 'rerun'); // collapsed until opened
            expect(await draftValues(page, mode, 1)).toEqual(expect1);
            expect(await draftValues(page, mode, 3)).toEqual(mode === 'separate' ? ['', ''] : ['']); // rerun starts empty

            // Nothing was recorded by accident
            expect(await page.evaluate(() => window.db.runs.filter((r) => r.completed).count())).toBe(1);
        });
    }
});

test.describe('Fix: editing a points run', () => {
    for (const mode of ['together', 'separate']) {
        test(`points (${mode}): Edit opens without errors and saves the new score`, async ({ page }) => {
            await openApp(page);
            const id = await seedEvent(page, { name: 'E', headers: ['H1'], heelers: ['L1'], ...MODES[mode] });
            await openRecord(page, id);
            await draft(page, mode, 0, 3);
            await runCards(page).first().getByRole('button', { name: 'Record' }).click();
            await runCards(page).first().getByRole('button', { name: 'Edit' }).click();
            await page.waitForTimeout(200); // the old code threw from a 100ms timer here
            await draft(page, mode, 0, 6);
            await runCards(page).first().getByRole('button', { name: 'Save' }).click();
            await expect(toast(page, 'Points updated successfully!')).toBeVisible();
            const run = await page.evaluate(() => window.db.runs.toArray().then((r) => r[0]));
            if (mode === 'together') expect(run.points).toBe(6);
            else expect([run.headerPoints, run.heelerPoints]).toEqual([6, 7]);
        });
    }
});

test.describe('Fix: pending runs are not counted as NT/NS', () => {
    for (const mode of Object.keys(MODES)) {
        test(`${mode}: one recorded and one pending run`, async ({ page }) => {
            await openApp(page);
            const id = await seedEvent(page, { name: 'S', headers: ['A'], heelers: ['L1', 'L2'], ...MODES[mode] });
            await page.evaluate(async ({ id, mode }) => {
                const run = (await window.dbHelpers.getRunsByEvent(id)).sort((a, b) => a.id - b.id)[0];
                if (mode === 'time') await window.dbHelpers.recordRunTime(run.id, { rawTime: 7, finalTime: 7, penalties: [] });
                else if (mode === 'together') await window.dbHelpers.recordRunPoints(run.id, { points: 4 });
                else await window.dbHelpers.recordRunPoints(run.id, { headerPoints: 4, heelerPoints: 3 });
            }, { id, mode });
            const header = await page.evaluate(async (id) => (await window.dbHelpers.getRoperStatistics(id)).headers[0], id);
            expect({ runs: header.totalRuns, scored: header.catches, failed: header.noTimes }).toEqual({ runs: 1, scored: 1, failed: 0 });
        });
    }

    test('explicit No Time and No Score are still counted', async ({ page }) => {
        await openApp(page);
        const t = await seedEvent(page, { name: 'T', headers: ['A'], heelers: ['L1'] });
        const p = await seedEvent(page, { name: 'P', headers: ['B'], heelers: ['L2'], scoringType: 'points', pointsTracking: 'separate' });
        await page.evaluate(async ({ t, p }) => {
            const [rt] = await window.dbHelpers.getRunsByEvent(t);
            await window.dbHelpers.recordRunTime(rt.id, { rawTime: null, finalTime: 999999, penalties: [] });
            const [rp] = await window.dbHelpers.getRunsByEvent(p);
            await window.dbHelpers.recordRunPoints(rp.id, { headerPoints: null, heelerPoints: null });
        }, { t, p });
        const nt = await page.evaluate(async (id) => (await window.dbHelpers.getRoperStatistics(id)).headers[0].noTimes, t);
        const ns = await page.evaluate(async (id) => (await window.dbHelpers.getRoperStatistics(id)).heelers[0].noTimes, p);
        expect([nt, ns]).toEqual([1, 1]);
    });
});

test.describe('Fix: reliable navigation between pages', () => {
    test('each page loads once per visit', async ({ page }) => {
        await openApp(page);
        await page.evaluate(() => {
            window.__loads = {};
            for (const name of ['loadHomePage', 'loadRopersPage', 'loadEventsPage', 'loadRecordPage', 'loadResultsPage']) {
                const original = window[name];
                window[name] = (...args) => { window.__loads[name] = (window.__loads[name] || 0) + 1; return original(...args); };
            }
        });
        for (const route of ['ropers', 'events', 'record', 'results', 'home']) {
            await page.evaluate((r) => window.router.navigate(r), route);
            await page.waitForFunction((r) => window.router.currentPage === r, route);
        }
        await page.waitForTimeout(200);
        expect(await page.evaluate(() => window.__loads)).toEqual({
            loadRopersPage: 1, loadEventsPage: 1, loadRecordPage: 1, loadResultsPage: 1, loadHomePage: 1,
        });
    });

    test('See Results, Record Runs →, Begin Event and Home links select the event even when loading is slow', async ({ page }) => {
        test.slow(); // deliberately slowed loading across four page trips; needs headroom under heavy parallel runs
        await openApp(page);
        const id = await seedEvent(page, { name: 'Slow Event', headers: ['H1'], heelers: ['L1'] });
        await seedEvent(page, { name: 'Other Event', headers: ['H2'], heelers: ['L2'] });
        // Make every event list take 400ms to load (the old 100ms delays lost this race)
        await page.evaluate(() => {
            const original = window.dbHelpers.getAllEvents.bind(window.dbHelpers);
            window.dbHelpers.getAllEvents = async () => { await new Promise((r) => setTimeout(r, 400)); return original(); };
        });

        // Home → recent event → View Results
        await page.evaluate(() => window.router.navigate('events'));
        await page.evaluate(() => window.router.navigate('home'));
        await page.locator('#recent-events > div', { hasText: 'Slow Event' }).click({ timeout: 15000 }); // per-step limit so a stall names the step
        await expect(page.locator('#results-event-select')).toHaveValue(String(id));
        await expect(page.locator('#results-container')).toBeVisible();

        // View Results → Record Runs →
        await page.locator('#results-container').getByRole('button', { name: /Record Runs/ }).first().click({ timeout: 15000 }); // per-step limit so a stall names the step
        await expect(page.locator('#record-event-select')).toHaveValue(String(id));
        await expect(runCards(page)).toHaveCount(1);

        // Record Runs → See Results
        await page.locator('#see-results-btn').click({ timeout: 15000 }); // per-step limit so a stall names the step
        await expect(page.locator('#results-event-select')).toHaveValue(String(id));

        // Manage Events → Begin Event
        await page.evaluate(() => window.router.navigate('events'));
        await page.getByRole('tab', { name: 'Manage Existing Events' }).click({ timeout: 15000 }); // per-step limit so a stall names the step
        await expect(page.locator(`#modify-event-select option[value="${id}"]`)).toBeAttached();
        await page.locator('#modify-event-select').selectOption(String(id));
        await page.locator('#begin-existing-event-btn').click({ timeout: 15000 }); // per-step limit so a stall names the step
        await expect(page.locator('#record-event-select')).toHaveValue(String(id));
        await expect(runCards(page)).toHaveCount(1);
    });
});

test.describe('Fix: names are escaped', () => {
    test('roper and event names with quotes or angle brackets display as typed', async ({ page }) => {
        await openApp(page);
        const tricky = { header: `Kelly O'Brien`, heeler: `<b>Bold</b> "Tex"`, event: `<i>Big</i> Roping` };
        const id = await seedEvent(page, { name: tricky.event, headers: [tricky.header], heelers: [tricky.heeler] });
        await page.evaluate(async (id) => {
            const [run] = await window.dbHelpers.getRunsByEvent(id);
            await window.dbHelpers.recordRunTime(run.id, { rawTime: 7, finalTime: 7, penalties: [] });
        }, id);

        await page.evaluate(() => window.router.navigate('ropers'));
        await page.evaluate(() => window.router.navigate('home'));
        await expect(page.locator('#recent-events h4')).toHaveText(tricky.event);

        await openRecord(page, id);
        await expect(runCards(page).first()).toContainText(`${tricky.header} & ${tricky.heeler}`);
        await expect(page.locator('#record-teams-list b')).toHaveCount(0);

        await page.locator('#see-results-btn').click();
        await expect(page.locator('#results-container')).toContainText(tricky.heeler);
        // Partner names are in the heeler's run details card (opened from the rankings)
        await page.locator('#results-container').getByRole('button', { name: `${tricky.heeler}: show individual runs` }).click();
        await expect(page.locator('#results-container')).toContainText(`w/ ${tricky.header}`);
        await expect(page.locator('#results-container b')).toHaveCount(0);
    });
});
