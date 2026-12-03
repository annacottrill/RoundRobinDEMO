// View Results redesign: states, progress, completion, shared ranks, money positions, run details,
// CSV (ranks, escaping, formula protection), navigation, scale, responsive layout and accessibility.
const { test, expect } = require('./fixtures');
const fs = require('fs');
const AxeBuilder = require('@axe-core/playwright').default;
const { openApp, confirmModal, toast, runCards, openRun } = require('./helpers');

const NT = 999999;
const LONGER = { headers: [['Frank Header', 6.5], ['Flint Header', 7.5], ['Blain Oddan', 8.5], ['Denice Tubbs', 8.5], ['Helly Hanson', 8.5]], heelers: ['Ann', 'Bea', 'Cal', 'Dee'] };

/**
 * Seed an event. `results[i]` lines up with runs in draw order:
 *  time: number | NT | null(pending) | 'rerun';  points together: number | 'NS' | null | 'rerun';
 *  points separate: [h, l] | 'NS' | null | 'rerun'.  Returns the event id.
 */
async function seed(page, { name = 'Weekly', headers, heelers, mode = 'time', results = [], placesToPay = null, status = 'active', pairings } = {}) {
    return page.evaluate(async ({ name, headers, heelers, mode, results, placesToPay, status, pairings }) => {
        const ids = {};
        for (const h of headers) ids[`H:${h}`] = await window.dbHelpers.addRoper({ name: h, position: 'header', skillLevel: 5 });
        for (const l of heelers) ids[`L:${l}`] = await window.dbHelpers.addRoper({ name: l, position: 'heeler', skillLevel: 5 });
        const hIds = headers.map((h) => ({ id: ids[`H:${h}`] }));
        const lIds = heelers.map((l) => ({ id: ids[`L:${l}`] }));
        const pairs = pairings
            ? pairings.map(([h, l], i) => ({ headerId: ids[h], heelerId: ids[l], round: i + 1 }))
            : window.app.generateRoundRobinPairings(hIds, lIds);
        const opts = mode === 'time' ? {} : { scoringType: 'points', pointsTracking: mode };
        const id = await window.dbHelpers.createEvent({
            name, date: window.app.getTodayDate(), roperIds: Object.values(ids), pairings: pairs, placesToPay, ...opts,
        });
        const runs = (await window.dbHelpers.getRunsByEvent(id)).sort((a, b) => a.id - b.id);
        for (let i = 0; i < results.length; i++) {
            const r = results[i];
            if (r === null || r === undefined) continue;
            if (r === 'rerun') {
                await window.db.runs.update(runs[i].id, { time: null, rawTime: null, points: null, headerPoints: null, heelerPoints: null, penalties: [], completed: false, isRerun: true });
            } else if (mode === 'time') {
                await window.dbHelpers.recordRunTime(runs[i].id, { rawTime: r === 999999 ? null : r, finalTime: r, penalties: [] });
            } else if (mode === 'together') {
                await window.dbHelpers.recordRunPoints(runs[i].id, r === 'NS' ? { points: null } : { points: r });
            } else {
                await window.dbHelpers.recordRunPoints(runs[i].id, r === 'NS' ? { headerPoints: null, heelerPoints: null } : { headerPoints: r[0], heelerPoints: r[1] });
            }
        }
        if (status === 'completed') await window.dbHelpers.updateEvent(id, { status: 'completed' });
        return id;
    }, { name, headers, heelers, mode, results, placesToPay, status, pairings });
}

/** The Longer Event from the brief: header averages 6.50, 7.50, 8.50, 8.50, 8.50 (4 catches each). */
async function seedLonger(page, extra = {}) {
    const hTimes = Object.fromEntries(LONGER.headers);
    const order = await page.evaluate(() => null);
    const id = await seed(page, { name: 'Longer Event', headers: LONGER.headers.map((h) => h[0]), heelers: LONGER.heelers, placesToPay: 3, ...extra });
    if (!extra.results) {
        await page.evaluate(async ({ id, hTimes }) => {
            const ropers = Object.fromEntries((await window.db.ropers.toArray()).map((r) => [r.id, r.name]));
            for (const run of await window.dbHelpers.getRunsByEvent(id)) {
                const t = hTimes[ropers[run.headerId]];
                await window.dbHelpers.recordRunTime(run.id, { rawTime: t, finalTime: t, penalties: [] });
            }
        }, { id, hTimes });
    }
    return id;
}

async function openResults(page, eventId) {
    await page.evaluate(() => window.router.navigate('results'));
    await page.waitForFunction(() => window.router.currentPage === 'results');
    if (eventId) {
        await expect(page.locator(`#results-event-select option[value="${eventId}"]`)).toBeAttached();
        await page.locator('#results-event-select').selectOption(String(eventId));
        await expect(page.locator('#results-status')).toBeVisible();
    }
}

const rows = (page, role) => page.locator(`[aria-labelledby="rankings-${role}-heading"] tbody tr`);
const uiRanks = async (page, role) => rows(page, role).evaluateAll((trs) => trs.map((tr) => [tr.cells[1].innerText.trim(), Number(tr.cells[0].innerText.trim())]));

async function downloadCsv(page) {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Results to CSV' }).click();
    return fs.readFileSync(await (await download).path(), 'utf8');
}
/** [name, rank] pairs from the HEADER or HEELER RANKINGS block of the CSV. */
function csvRanks(csv, section) {
    const lines = csv.split('\n');
    const start = lines.indexOf(`${section} RANKINGS`) + 2;
    const out = [];
    for (let i = start; i < lines.length && lines[i] !== ''; i++) {
        const m = lines[i].match(/^(\d+),"((?:[^"]|"")*)"/);
        out.push([m[2].replace(/""/g, '"'), Number(m[1])]);
    }
    return out;
}

test.describe('Event selection and empty states', () => {
    test('no events: explains and links to Manage Events', async ({ page }) => {
        await openApp(page);
        await openResults(page);
        await expect(page.locator('#results-no-events')).toBeVisible();
        await expect(page.locator('#results-choose-event')).toBeHidden();
        await page.locator('#results-no-events').getByRole('button', { name: 'Go to Manage Events' }).click();
        await expect(page.locator('#page-events')).toHaveClass(/active/);
    });

    test('lists active and completed events; nothing selected shows a prompt', async ({ page }) => {
        await openApp(page);
        await seed(page, { name: 'Live', headers: ['H1'], heelers: ['L1'] });
        await seed(page, { name: 'Done', headers: ['H2'], heelers: ['L2'], results: [7], status: 'completed' });
        await openResults(page);
        await expect(page.locator('#results-choose-event')).toBeVisible();
        await expect(page.locator('#results-event-select')).toContainText('Live');
        await expect(page.locator('#results-event-select')).toContainText('Done - ');
        await expect(page.locator('#results-event-select')).toContainText('(Completed)');
    });

    for (const [mode, label] of [['time', 'Time'], ['together', 'Points · Together'], ['separate', 'Points · Separate']]) {
        test(`shows the scoring type (${label}) and paying positions`, async ({ page }) => {
            await openApp(page);
            const id = await seed(page, { headers: ['H1'], heelers: ['L1'], mode, placesToPay: 2 });
            await openResults(page, id);
            await expect(page.locator('#results-event-summary')).toContainText(label);
            await expect(page.locator('#results-event-summary')).toContainText('Paying top 2 places');
        });
    }

    test('no paying positions configured: no paying text or legend', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { headers: ['H1'], heelers: ['L1'], results: [7] });
        await openResults(page, id);
        await expect(page.locator('#results-event-summary')).not.toContainText('Paying');
        await expect(page.locator('#results-container')).not.toContainText('money positions');
    });
});

test.describe('Event status and progress', () => {
    for (const [mode, results, expected] of [
        ['time', [7, NT, null, 'rerun'], '2 of 4 runs recorded'],
        ['together', [5, 'NS', null, 'rerun'], '2 of 4 runs recorded'],
        ['separate', [[3, 2], 'NS', null, 'rerun'], '2 of 4 runs recorded'],
    ]) {
        test(`${mode}: preliminary results count NT/NS as recorded, not pending or reruns`, async ({ page }) => {
            await openApp(page);
            const id = await seed(page, { headers: ['H1', 'H2'], heelers: ['L1', 'L2'], mode, results, placesToPay: 1 });
            await openResults(page, id);
            const status = page.locator('#results-status');
            await expect(status).toHaveAttribute('data-state', 'preliminary');
            await expect(status).toContainText('Preliminary Results');
            await expect(status).toContainText(expected);
            await expect(status).toContainText('1 rerun pending');
            // Early completion is available, but Record Runs is the main action
            await expect(status.getByRole('button', { name: 'Mark as Completed' })).toHaveClass(/rr-btn-quiet/);
            await expect(status.getByRole('button', { name: 'Record Runs' })).toHaveClass(/rr-btn-primary/);
            await expect(page.locator('#results-container')).toContainText('subject to change');
            await expect(page.locator('#results-container')).not.toContainText('Warning');
        });
    }

    test('Record Runs opens the same event', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { headers: ['H1', 'H2'], heelers: ['L1'], results: [7] });
        await openResults(page, id);
        await page.locator('#results-status').getByRole('button', { name: 'Record Runs' }).click();
        await expect(page.locator('#record-event-select')).toHaveValue(String(id));
        await expect(runCards(page)).toHaveCount(2);
    });

    test('all runs recorded: ready to finalize, still active, corrections allowed', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { headers: ['H1', 'H2'], heelers: ['L1'], results: [7, NT] });
        await openResults(page, id);
        const status = page.locator('#results-status');
        await expect(status).toHaveAttribute('data-state', 'ready');
        await expect(status).toContainText('All times recorded!');
        await expect(status).toContainText('You can still make corrections');
        await expect(status.getByRole('button', { name: 'Mark as Completed' })).toBeVisible();
        await expect(status.getByRole('button', { name: 'Record Runs' })).toBeVisible();
        expect(await page.evaluate((id) => window.db.events.get(id).then((e) => e.status), id)).toBe('active');
    });

    test('completion asks first; Cancel keeps it active; Complete finalizes; Reactivate reopens', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { name: 'Finals', headers: ['H1', 'H2'], heelers: ['L1'], results: [7, 'rerun'] });
        await page.evaluate((id) => window.db.runs.where('eventId').equals(id).modify({ completed: true, time: 8, isRerun: false }), id);
        await openResults(page, id);

        await page.getByRole('button', { name: 'Mark as Completed' }).click();
        const dialog = page.getByRole('alertdialog', { name: 'Complete Event?' });
        await expect(dialog).toContainText('All runs have been recorded. Completing this event will finalize the results and prevent further scoring changes unless the event is reopened.');
        await expect(dialog.getByRole('button', { name: 'Complete Event' })).toBeVisible();
        await dialog.getByRole('button', { name: 'Cancel' }).click();
        expect(await page.evaluate((id) => window.db.events.get(id).then((e) => e.status), id)).toBe('active');

        await page.getByRole('button', { name: 'Mark as Completed' }).click();
        await dialog.getByRole('button', { name: 'Complete Event' }).click();
        const status = page.locator('#results-status');
        await expect(status).toHaveAttribute('data-state', 'completed');
        await expect(status).toContainText('Final Results');
        await expect(page.locator('#results-event-summary')).toContainText('Completed');
        await expect(page.locator('#results-event-select option:checked')).toContainText('(Completed)');
        await expect(page.locator('#results-container')).not.toContainText('subject to change');

        // Other pages reflect the change
        await page.evaluate(() => window.router.navigate('record'));
        await expect(page.locator('#record-event-select')).not.toContainText('Finals');
        await page.evaluate(() => window.router.navigate('events'));
        await page.getByRole('tab', { name: 'Manage Existing Events' }).click();
        await page.locator('#modify-event-select').selectOption(String(id));
        await expect(page.locator('#modify-event-status-badge')).toHaveText('Completed');

        await openResults(page, id);
        await page.getByRole('button', { name: 'Reactivate Event' }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Reactivate Event' }).click();
        await expect(toast(page, 'Event reactivated!')).toBeVisible();
        await expect(page.locator('#results-status')).toHaveAttribute('data-state', 'ready');
        await page.evaluate(() => window.router.navigate('record'));
        await expect(page.locator('#record-event-select')).toContainText('Finals');
    });

    test('a completed event with no recorded runs can still be reactivated', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { headers: ['H1'], heelers: ['L1'], status: 'completed' });
        await openResults(page, id);
        await expect(page.locator('#results-status')).toContainText('Final Results');
        await expect(page.getByRole('button', { name: 'Reactivate Event' })).toBeVisible();
        await expect(page.locator('#results-container')).toContainText('No completed runs yet.');
    });
});

test.describe('Rankings, ties and money positions', () => {
    test('Longer Event: shared ranks 1, 2, 3, 3, 3; all tied cutoff positions highlighted', async ({ page }) => {
        await openApp(page);
        const id = await seedLonger(page);
        await openResults(page, id);
        expect(await uiRanks(page, 'header')).toEqual([
            ['Frank Header', 1], ['Flint Header', 2], ['Blain Oddan', 3], ['Denice Tubbs', 3], ['Helly Hanson', 3],
        ]);
        await expect(rows(page, 'header').locator('[data-money]')).toHaveCount(0);
        await expect(page.locator('[aria-labelledby="rankings-header-heading"] tbody tr[data-money="true"]')).toHaveCount(5);
        // Not color alone: each money row has a labelled ribbon icon, and the legend explains it
        await expect(rows(page, 'header').first().getByRole('img', { name: 'Money position' })).toBeVisible();
        await expect(page.locator('[aria-labelledby="rankings-header-heading"]')).toContainText('money positions (top 3)');
        // No medal styling, numbers right-aligned
        await expect(page.locator('#results-container .bg-yellow-400')).toHaveCount(0);
        expect(await rows(page, 'header').first().locator('td').nth(6).evaluate((td) => getComputedStyle(td).textAlign)).toBe('right');
    });

    test('a tie below the cutoff is not highlighted; ropers with no result never are', async ({ page }) => {
        await openApp(page);
        // Runs: H1&L1 H2&L2 H3&L1 H4&L2 H1&L2 H2&L1 H3&L2 H4&L1
        const id = await seed(page, {
            headers: ['H1', 'H2', 'H3', 'H4'], heelers: ['L1', 'L2'], placesToPay: 2,
            results: [6, 7, 7, NT, 6, 7, 7, NT],
        });
        await openResults(page, id);
        const header = await uiRanks(page, 'header');
        expect(header).toEqual([['H1', 1], ['H2', 2], ['H3', 2], ['H4', 4]]);
        const money = await rows(page, 'header').evaluateAll((trs) => trs.map((tr) => tr.dataset.money === 'true'));
        expect(money).toEqual([true, true, true, false]);
    });
});

test.describe('CSV export', () => {
    test('Longer Event CSV ranks are 1, 2, 3, 3, 3 like the screen', async ({ page }) => {
        await openApp(page);
        const id = await seedLonger(page);
        await openResults(page, id);
        const csv = await downloadCsv(page);
        expect(csvRanks(csv, 'HEADER')).toEqual(await uiRanks(page, 'header'));
        expect(csvRanks(csv, 'HEADER').map((r) => r[1])).toEqual([1, 2, 3, 3, 3]);
        expect(csvRanks(csv, 'HEELER')).toEqual(await uiRanks(page, 'heeler'));
    });

    for (const [mode, results, status] of [
        ['time', [6, NT, 6, null, 7, 'rerun', 6, 7], 'active'],
        ['together', [5, 'NS', 5, null, 4, 'rerun', 5, 4], 'active'],
        ['separate', [[3, 2], 'NS', [3, 2], null, [2, 3], 'rerun', [3, 2], [2, 3]], 'active'],
        ['time', [6, NT, 6, 7, 7, 6, 6, 7], 'completed'],
        ['separate', [[3, 2], [3, 2], [2, 3], 'NS', [3, 2], [3, 2], [2, 3], [3, 3]], 'completed'],
    ]) {
        test(`${mode} (${status}): CSV ranks match the screen with ties, NT/NS, pending and reruns`, async ({ page }) => {
            await openApp(page);
            const id = await seed(page, { headers: ['H1', 'H2', 'H3', 'H4'], heelers: ['L1', 'L2'], mode, results, status, placesToPay: 2 });
            await openResults(page, id);
            const csv = await downloadCsv(page);
            expect(csvRanks(csv, 'HEADER')).toEqual(await uiRanks(page, 'header'));
            expect(csvRanks(csv, 'HEELER')).toEqual(await uiRanks(page, 'heeler'));
        });
    }

    test('names with commas, quotes, line breaks and formula characters are exported safely', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, {
            name: 'Finals, Round 2',
            headers: ['Smith, Jr.', 'Tex "Slick"', '=SUM(A1:A9)'], heelers: ['@Home', 'Line\nBreak'],
            results: [6, 7, 8, 6, 7, 8],
        });
        await openResults(page, id);
        const csv = await downloadCsv(page);
        expect(csv).toContain('"Event: Finals, Round 2"\n');
        expect(csv).toContain(',"Smith, Jr.",');
        expect(csv).toContain(',"Tex ""Slick""",');
        expect(csv).toContain(`,"'=SUM(A1:A9)",`);
        expect(csv).toContain(`"'@Home"`);
        expect(csv).toContain('"Line\nBreak"');
        // Numbers are not altered
        expect(csv).toMatch(/\n1,"Smith, Jr\.",2,0,12,6,6\n/);
        expect(csv).not.toMatch(/'\d/);
    });
});

test.describe('Individual Run Details', () => {
    test('collapsed by default (not even built); opening shows every run in draw order, several at once', async ({ page }) => {
        await openApp(page);
        // Runs: H1&L1 H2&L2 H1&L2 H2&L1
        const id = await seed(page, { headers: ['H1', 'H2'], heelers: ['L1', 'L2'], results: [6.25, NT, null, 'rerun'] });
        await openResults(page, id);
        const toggles = page.locator('.rr-detail-toggle');
        await expect(toggles).toHaveCount(4);
        expect(await toggles.evaluateAll((b) => b.every((x) => x.getAttribute('aria-expanded') === 'false'))).toBe(true);
        expect(await page.locator('.rr-detail-body').evaluateAll((b) => b.every((x) => x.hidden && x.innerHTML === ''))).toBe(true);

        const h1 = page.locator('[data-role="header"][data-roper-id]').filter({ hasText: 'H1' });
        await h1.locator('.rr-detail-toggle').click();
        await expect(h1.locator('.rr-detail-toggle')).toHaveAttribute('aria-expanded', 'true');
        const items = h1.locator('.rr-detail-body li');
        await expect(items).toHaveCount(2);
        await expect(items.nth(0)).toContainText('#1');
        await expect(items.nth(0)).toContainText('w/ L1');
        await expect(items.nth(0)).toContainText('6.25s');
        await expect(items.nth(1)).toContainText('#3');
        await expect(items.nth(1)).toContainText('Pending');
        await expect(items.nth(1)).not.toContainText('NT');            // pending is not a failure
        await expect(h1.locator('.rr-detail-body')).toContainText('Catches / NT');

        const h2 = page.locator('[data-role="header"][data-roper-id]').filter({ hasText: 'H2' });
        await h2.locator('.rr-detail-toggle').click();
        await expect(h2.locator('.rr-detail-body li').nth(0)).toContainText('NT');
        await expect(h2.locator('.rr-detail-body li').nth(1)).toContainText('Rerun pending');
        await expect(h1.locator('.rr-detail-toggle')).toHaveAttribute('aria-expanded', 'true'); // both open

        await h1.locator('.rr-detail-toggle').click();
        await expect(h1.locator('.rr-detail-body')).toBeHidden();
    });

    test('points separate details show each roper their own points and NS', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { headers: ['H1'], heelers: ['L1', 'L2'], mode: 'separate', results: [[4, 2], 'NS'] });
        await openResults(page, id);
        await page.getByRole('button', { name: 'L1: show individual runs' }).click();
        await expect(page.locator('#results-container [data-role="heeler"][data-open="true"] li')).toContainText('2');
        await page.getByRole('button', { name: 'H1: show individual runs' }).click();
        const h1 = page.locator('[data-role="header"][data-open="true"] li');
        await expect(h1.nth(0)).toContainText('4');
        await expect(h1.nth(1)).toContainText('NS');
    });

    test('a ranking name opens the matching card, scrolls to it and focuses it (mouse and keyboard)', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 700 });
        await openApp(page);
        const id = await seedLonger(page);
        await openResults(page, id);
        await page.getByRole('button', { name: 'Helly Hanson: show individual runs' }).click();
        const card = page.locator('[data-role="header"][data-open="true"]');
        await expect(card).toHaveCount(1);
        await expect(card).toContainText('Helly Hanson');
        await expect(card).toBeInViewport();
        await expect(card.locator('.rr-detail-toggle')).toBeFocused();

        await page.getByRole('button', { name: 'Ann: show individual runs' }).focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('[data-role="heeler"][data-open="true"]')).toContainText('Ann');
        await expect(page.locator('[data-role="header"][data-open="true"]')).toHaveCount(1); // Helly still open
    });

    test('duplicate names and a roper in both roles open the right card (by id and role)', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, {
            headers: ['Sam', 'Pat'], heelers: ['Sam', 'Lee'],
            // Pat also heels once (as if their position changed after the draw)
            pairings: [['H:Sam', 'L:Sam'], ['H:Pat', 'L:Lee'], ['H:Sam', 'L:Lee'], ['H:Pat', 'L:Sam']],
            results: [6, 7, 8, 9],
        });
        // Make header Pat appear as a heeler in run 2 by pointing it at Pat's id
        await page.evaluate(async (id) => {
            const ropers = await window.db.ropers.toArray();
            const pat = ropers.find((r) => r.name === 'Pat');
            const runs = (await window.dbHelpers.getRunsByEvent(id)).sort((a, b) => a.id - b.id);
            const sam = ropers.find((r) => r.name === 'Sam' && r.position === 'header');
            await window.db.runs.update(runs[2].id, { headerId: sam.id, heelerId: pat.id });
        }, id);
        await openResults(page, id);
        const headerSam = rows(page, 'header').filter({ hasText: 'Sam' });
        const heelerSam = rows(page, 'heeler').filter({ hasText: 'Sam' });
        const headerSamId = await headerSam.getByRole('button').getAttribute('aria-controls');
        const heelerSamId = await heelerSam.getByRole('button').getAttribute('aria-controls');
        expect(headerSamId).toMatch(/^details-header-\d+$/);
        expect(heelerSamId).toMatch(/^details-heeler-\d+$/);
        expect(headerSamId.split('-')[2]).not.toBe(heelerSamId.split('-')[2]);

        await heelerSam.getByRole('button').click();
        await expect(page.locator(`#${heelerSamId}`)).toHaveAttribute('data-open', 'true');
        await expect(page.locator(`#${headerSamId}`)).not.toHaveAttribute('data-open', 'true');

        // Pat has a card in both columns (same roper id); the heeler row opens the heeler card only
        const patHeeler = await rows(page, 'heeler').filter({ hasText: 'Pat' }).getByRole('button').getAttribute('aria-controls');
        const patHeader = await rows(page, 'header').filter({ hasText: 'Pat' }).getByRole('button').getAttribute('aria-controls');
        expect(patHeeler.split('-')[2]).toBe(patHeader.split('-')[2]);          // same roper
        expect([patHeeler.split('-')[1], patHeader.split('-')[1]]).toEqual(['heeler', 'header']);
        await rows(page, 'heeler').filter({ hasText: 'Pat' }).getByRole('button').click();
        await expect(page.locator(`#${patHeeler}`)).toHaveAttribute('data-open', 'true');
        await expect(page.locator(`#${patHeader}`)).not.toHaveAttribute('data-open', 'true');
    });
});

test.describe('Navigation and unsaved entries', () => {
    test('unsaved entries on Record Runs are not counted or exported, and survive the round trip', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { headers: ['H1', 'H2'], heelers: ['L1'], results: [7] });
        await page.evaluate(() => window.router.navigate('record'));
        await page.locator('#record-event-select').selectOption(String(id));
        await openRun(page, 1);
        await runCards(page).nth(1).locator('input[id^="raw-time-"]').fill('5.55');
        await page.locator('#see-results-btn').click();
        await expect(page.locator('#results-event-select')).toHaveValue(String(id));
        await expect(confirmModal(page).modal).toBeHidden();
        await expect(page.locator('#results-status')).toContainText('1 of 2 runs recorded');
        const csv = await downloadCsv(page);
        expect(csv).not.toContain('5.55');

        await page.locator('#results-status').getByRole('button', { name: 'Record Runs' }).click();
        await expect(runCards(page).nth(1).locator('input[id^="raw-time-"]')).toHaveValue('5.55');
    });
});

test.describe('Large events', () => {
    test('a 400-run event renders quickly without building detail cards', async ({ page }) => {
        test.slow();
        await openApp(page);
        const headers = Array.from({ length: 20 }, (_, i) => `Header ${i + 1}`);
        const heelers = Array.from({ length: 20 }, (_, i) => `Heeler ${i + 1}`);
        const results = Array.from({ length: 400 }, (_, i) => (i % 9 === 0 ? NT : 6 + (i % 17) / 10));
        const id = await seed(page, { headers, heelers, results, placesToPay: 4 });
        await page.evaluate(() => window.router.navigate('results'));
        await expect(page.locator(`#results-event-select option[value="${id}"]`)).toBeAttached();
        const start = Date.now();
        await page.locator('#results-event-select').selectOption(String(id));
        await expect(rows(page, 'header')).toHaveCount(20);
        expect(Date.now() - start).toBeLessThan(2500);
        expect(await page.locator('.rr-detail-body').evaluateAll((b) => b.filter((x) => x.innerHTML !== '').length)).toBe(0);
        await page.getByRole('button', { name: 'Header 7: show individual runs' }).click();
        await expect(page.locator('[data-role="header"][data-open="true"] li')).toHaveCount(20);
    });
});

for (const [label, viewport] of [['small phone', { width: 320, height: 700 }], ['phone', { width: 375, height: 812 }], ['tablet', { width: 768, height: 1024 }], ['desktop', { width: 1280, height: 900 }]]) {
    test.describe(`View Results on ${label}`, () => {
        test.use({ viewport });

        test('no page-level sideways scrolling with long names; tables scroll inside with names pinned', async ({ page }) => {
            await openApp(page);
            const id = await seed(page, {
                headers: ['Maximiliano Bartholomew Featherstonehaugh-Montgomery', 'Jo'], heelers: ['Christopherson-Vanderbilt Alexandria', 'Al'],
                results: [6, NT, 7, 8], placesToPay: 1,
            });
            await openResults(page, id);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
            const region = page.getByRole('region', { name: 'Header Rankings table' });
            await region.scrollIntoViewIfNeeded();
            await expect(region).toBeVisible();
            const nameCell = rows(page, 'header').first().locator('td').nth(1);
            expect(await nameCell.evaluate((td) => getComputedStyle(td).position)).toBe('sticky');
            // Every statistic is reachable by scrolling the table
            await region.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
            await expect(rows(page, 'header').first().locator('td').last()).toBeInViewport();
            await expect(nameCell).toBeInViewport();
        });

        test('meets WCAG AA in each state, with details and the completion dialog open', async ({ page }) => {
            await openApp(page);
            const prelim = await seed(page, { name: 'Prelim', headers: ['H1', 'H2'], heelers: ['L1', 'L2'], results: [6, NT, null, 'rerun'], placesToPay: 1 });
            const ready = await seed(page, { name: 'Ready', headers: ['H3', 'H4'], heelers: ['L3'], mode: 'separate', results: [[3, 2], 'NS'], placesToPay: 1 });
            const done = await seed(page, { name: 'Done', headers: ['H5'], heelers: ['L5'], mode: 'together', results: [4], status: 'completed' });
            const check = async () => {
                await page.waitForTimeout(350);
                const r = await new AxeBuilder({ page }).include('#page-results').include('#confirm-modal').withTags(['wcag2a', 'wcag2aa']).analyze();
                const fails = r.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}: ${n.failureSummary}`));
                expect(fails, fails.join('\n')).toEqual([]);
            };
            await openResults(page, prelim);
            await page.getByRole('button', { name: 'H1: show individual runs' }).click();
            await page.getByRole('button', { name: 'H2: show individual runs' }).click();
            await check();
            await page.locator('#results-event-select').selectOption(String(ready));
            await page.getByRole('button', { name: 'Mark as Completed' }).click();
            await check();
            await page.keyboard.press('Escape');
            await page.locator('#results-event-select').selectOption(String(done));
            await check();
        });
    });
}

test('Help describes the time-event ranking correctly', async ({ page }) => {
    await openApp(page, 'help');
    const help = page.locator('#page-help');
    await expect(help).toContainText('ranked by most catches, then by fastest average time');
    await expect(help).toContainText('does not break ties');
    await expect(help).not.toContainText('lowest total time wins');
    await expect(help).not.toContainText('lowest total wins');
});
