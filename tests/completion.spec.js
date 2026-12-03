// Event completion rules shared by View Results and Manage Events (app.completeEvent / app.reactivateEvent):
// normal completion, early completion with outstanding runs, counts and wording, preserved runs,
// standings/CSV unchanged, reactivation and resuming scoring. Also rank alignment and "Catches".
const { test, expect } = require('./fixtures');
const fs = require('fs');
const { openApp, confirmModal, toast, runCards, openRun } = require('./helpers');

const NT = 999999;
const MODES = {
    time: {},
    together: { scoringType: 'points', pointsTracking: 'together' },
    separate: { scoringType: 'points', pointsTracking: 'separate' },
};

/** results[i]: value | 'NT'/'NS' | null (pending) | 'rerun', in draw order. 2 headers x 2 heelers = 4 runs by default. */
async function seed(page, { mode = 'time', results = [], headers = ['H1', 'H2'], heelers = ['L1', 'L2'], placesToPay = 1 } = {}) {
    return page.evaluate(async ({ mode, results, headers, heelers, opts, placesToPay }) => {
        const h = [], l = [];
        for (const n of headers) h.push(await window.dbHelpers.addRoper({ name: n, position: 'header', skillLevel: 5 }));
        for (const n of heelers) l.push(await window.dbHelpers.addRoper({ name: n, position: 'heeler', skillLevel: 5 }));
        const id = await window.dbHelpers.createEvent({
            name: 'Rainout', date: window.app.getTodayDate(), roperIds: [...h, ...l], placesToPay, ...opts,
            pairings: window.app.generateRoundRobinPairings(h.map((id) => ({ id })), l.map((id) => ({ id }))),
        });
        const runs = (await window.dbHelpers.getRunsByEvent(id)).sort((a, b) => a.id - b.id);
        for (let i = 0; i < results.length; i++) {
            const r = results[i];
            if (r === null) continue;
            if (r === 'rerun') {
                await window.db.runs.update(runs[i].id, { completed: false, isRerun: true, time: null, points: null, headerPoints: null, heelerPoints: null });
            } else if (mode === 'time') {
                await window.dbHelpers.recordRunTime(runs[i].id, r === 'NT' ? { rawTime: null, finalTime: 999999, penalties: [] } : { rawTime: r, finalTime: r, penalties: [] });
            } else if (mode === 'together') {
                await window.dbHelpers.recordRunPoints(runs[i].id, r === 'NS' ? { points: null } : { points: r });
            } else {
                await window.dbHelpers.recordRunPoints(runs[i].id, r === 'NS' ? { headerPoints: null, heelerPoints: null } : { headerPoints: r[0], heelerPoints: r[1] });
            }
        }
        return id;
    }, { mode, results, headers, heelers, opts: MODES[mode], placesToPay });
}

const runsSnapshot = (page) => page.evaluate(() => window.db.runs.toArray());
const status = (page, id) => page.evaluate((id) => window.db.events.get(id).then((e) => e.status), id);

async function openResults(page, id) {
    await page.evaluate(() => window.router.navigate('results'));
    await expect(page.locator(`#results-event-select option[value="${id}"]`)).toBeAttached();
    await page.locator('#results-event-select').selectOption(String(id));
    await expect(page.locator('#results-status')).toBeVisible();
}
async function openManage(page, id) {
    await page.evaluate(() => window.router.navigate('events'));
    await page.getByRole('tab', { name: 'Manage Existing Events' }).click();
    await page.locator('#modify-event-select').selectOption(String(id));
    await expect(page.locator('#modify-event-section')).toBeVisible();
}
/** Click "Mark as Completed" on either page. */
async function startCompletion(page, where, id) {
    if (where === 'results') {
        await openResults(page, id);
        await page.locator('#results-status').getByRole('button', { name: 'Mark as Completed' }).click();
    } else {
        await openManage(page, id);
        await page.locator('#toggle-event-status-btn').click();
    }
}

test.describe('Early completion wording', () => {
    for (const [results, recorded, total, outstanding, reruns] of [
        [[6, null, null, null], 1, 4, 'There are 3 outstanding runs.', ''],
        [[6, 7, 8, null], 3, 4, 'There is 1 outstanding run.', ''],
        [[6, 'rerun', null, 7], 2, 4, 'There are 2 outstanding runs, including 1 pending rerun.', ''],
        [['rerun', 'rerun', 8, 9], 2, 4, 'There are 2 outstanding runs, including 2 pending reruns.', ''],
    ]) {
        test(`${recorded} of ${total}: "${outstanding}"`, async ({ page }) => {
            await openApp(page);
            const id = await seed(page, { results });
            await startCompletion(page, 'results', id);
            const dialog = page.getByRole('alertdialog', { name: 'Complete Event Early?' });
            await expect(dialog).toContainText(`${recorded} of ${total} runs have been recorded. ${outstanding}`);
            await expect(dialog).toContainText('Completing this event now will finalize the results using only the recorded runs.');
            await expect(dialog).toContainText('Outstanding runs will remain unrecorded, and further scoring changes will require reopening the event.');
            await expect(dialog).toContainText('Are you sure you want to complete this event early?');
            if (!outstanding.includes('rerun')) await expect(dialog).not.toContainText('rerun');
            await expect(dialog.getByRole('button', { name: 'Complete Event Early' })).toHaveClass(/rr-btn-danger/);
            await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
        });
    }

    test('a one-run event uses singular wording', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { headers: ['H1'], heelers: ['L1'] });
        await startCompletion(page, 'results', id);
        await expect(page.getByRole('alertdialog')).toContainText('0 of 1 run has been recorded. There is 1 outstanding run.');
    });
});

for (const where of ['results', 'manage']) {
    test.describe(`Completion from ${where === 'results' ? 'View Results' : 'Manage Events'}`, () => {
        test('all runs recorded: the normal confirmation', async ({ page }) => {
            await openApp(page);
            const id = await seed(page, { results: [6, 'NT', 7, 8] });
            await startCompletion(page, where, id);
            const dialog = page.getByRole('alertdialog', { name: 'Complete Event?' });
            await expect(dialog).toContainText('All runs have been recorded.');
            await expect(dialog).not.toContainText('early');
            await dialog.getByRole('button', { name: 'Complete Event' }).click();
            await expect(toast(page, 'Event marked as completed!')).toBeVisible();
            expect(await status(page, id)).toBe('completed');
        });

        test('cancelling early completion changes nothing', async ({ page }) => {
            await openApp(page);
            const id = await seed(page, { results: [6, 'rerun', null, 7] });
            const before = await runsSnapshot(page);
            await startCompletion(page, where, id);
            await page.getByRole('alertdialog', { name: 'Complete Event Early?' }).getByRole('button', { name: 'Cancel' }).click();
            expect(await status(page, id)).toBe('active');
            expect(await runsSnapshot(page)).toEqual(before);
        });

        for (const mode of Object.keys(MODES)) {
            test(`${mode}: early completion keeps outstanding runs, standings and CSV as they were`, async ({ page }) => {
                await openApp(page);
                const results = mode === 'time' ? [6, 'NT', null, 'rerun'] : mode === 'together' ? [5, 'NS', null, 'rerun'] : [[3, 2], 'NS', null, 'rerun'];
                const id = await seed(page, { mode, results });
                const runsBefore = await runsSnapshot(page);
                const statsBefore = await page.evaluate((id) => window.dbHelpers.getRoperStatistics(id), id);

                await startCompletion(page, where, id);
                await page.getByRole('alertdialog', { name: 'Complete Event Early?' }).getByRole('button', { name: 'Complete Event Early' }).click();
                await expect(toast(page, 'Event completed early')).toBeVisible();
                expect(await status(page, id)).toBe('completed');

                // Nothing converted to NT/NS/zero; pending and rerun states untouched; standings identical
                expect(await runsSnapshot(page)).toEqual(runsBefore);
                expect(await page.evaluate((id) => window.dbHelpers.getRoperStatistics(id), id)).toEqual(statsBefore);

                // View Results says it was completed early, with the count
                await openResults(page, id);
                const card = page.locator('#results-status');
                await expect(card).toHaveAttribute('data-state', 'completed');
                await expect(card).toHaveAttribute('data-early', 'true');
                await expect(card).toContainText('Completed early');
                await expect(card).toContainText('Event completed with outstanding runs · 2 of 4 runs recorded');
                await expect(card).toContainText('2 runs were not recorded, including 1 pending rerun');
                await expect(card.getByRole('button', { name: 'Mark as Completed' })).toHaveCount(0);

                // CSV keeps pending runs as Pending and the event as Completed
                const download = page.waitForEvent('download');
                await page.getByRole('button', { name: 'Export Results to CSV' }).click();
                const csv = fs.readFileSync(await (await download).path(), 'utf8');
                expect(csv).toContain('Status: Completed');
                expect((csv.match(/Pending\n/g) || []).length).toBe(2);
                const ranks = await page.locator('[aria-labelledby="rankings-header-heading"] tbody tr').evaluateAll((trs) => trs.map((tr) => tr.cells[0].innerText.trim()));
                const csvHeaderRanks = csv.split('HEADER RANKINGS\n')[1].split('\n\n')[0].split('\n').slice(1).map((l) => l.split(',')[0]);
                expect(csvHeaderRanks).toEqual(ranks);

                // Completed events stay read-only: not offered on Record Runs
                await page.evaluate(() => window.router.navigate('record'));
                await expect(page.locator('#record-event-select')).not.toContainText('Rainout');
            });
        }

        test('reactivating an early-completed event resumes recording the outstanding runs', async ({ page }) => {
            await openApp(page);
            const id = await seed(page, { results: [6, 'rerun', null, 7] });
            await startCompletion(page, where, id);
            await page.getByRole('alertdialog').getByRole('button', { name: 'Complete Event Early' }).click();
            await expect(toast(page, 'Event completed early')).toBeVisible();

            if (where === 'results') {
                await page.locator('#results-status').getByRole('button', { name: 'Reactivate Event' }).click();
            } else {
                await page.locator('#reactivate-event-btn').click();
            }
            await page.getByRole('alertdialog', { name: 'Reactivate Event?' }).getByRole('button', { name: 'Reactivate Event' }).click();
            await expect(toast(page, 'Event reactivated!')).toBeVisible();
            expect(await status(page, id)).toBe('active');

            await page.evaluate(() => window.router.navigate('record'));
            await page.locator('#record-event-select').selectOption(String(id));
            await expect(runCards(page).nth(1)).toHaveAttribute('data-status', 'rerun');
            await expect(runCards(page).nth(2)).toHaveAttribute('data-status', 'pending');
            await openRun(page, 1);
            await runCards(page).nth(1).locator('input[id^="raw-time-"]').fill('8.25');
            await runCards(page).nth(1).locator('input[id^="raw-time-"]').press('Enter');
            await expect(page.locator('#record-progress')).toContainText('3 of 4 runs recorded');
        });
    });
}

test.describe('Rankings refinements', () => {
    test('rank numbers line up with and without the money ribbon', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { headers: ['H1', 'H2', 'H3'], heelers: ['L1'], results: [6, 7, 8], placesToPay: 1 });
        await openResults(page, id);
        const rows = page.locator('[aria-labelledby="rankings-header-heading"] tbody tr');
        await expect(rows.nth(0)).toHaveAttribute('data-money', 'true');
        await expect(rows.nth(1)).not.toHaveAttribute('data-money', 'true');
        const numberX = await rows.evaluateAll((trs) => trs.map((tr) => {
            const cell = tr.cells[0];
            const range = document.createRange();
            range.selectNodeContents(cell.lastChild);            // the rank number text
            return Math.round(range.getBoundingClientRect().left);
        }));
        expect(new Set(numberX).size).toBe(1);
        await expect(rows.nth(0).locator('td').first()).toHaveText('1');  // slot adds no text
    });

    test('time events say "Catches" in the tables and run details; heading colours match', async ({ page }) => {
        await openApp(page);
        const id = await seed(page, { results: [6, 7, 8, 9] });
        await openResults(page, id);
        await expect(page.locator('[aria-labelledby="rankings-header-heading"] thead')).toContainText('Catches');
        await expect(page.locator('[aria-labelledby="rankings-heeler-heading"] thead')).toContainText('Catches');
        await page.getByRole('button', { name: 'H1: show individual runs' }).click();
        await expect(page.locator('[data-role="header"][data-open="true"]')).toContainText('Catches / NT');
        const color = (sel) => page.locator(sel).evaluate((el) => getComputedStyle(el).color);
        expect(await color('#rankings-header-heading')).toBe(await color('#run-details-heading ~ div h3 >> nth=0'));
        expect(await color('#rankings-heeler-heading')).toBe(await color('#run-details-heading ~ div h3 >> nth=1'));
        expect(await color('#rankings-header-heading')).not.toBe(await color('#rankings-heeler-heading'));
    });

    test('the money legend appears in both sections and wraps on small screens', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 700 });
        await openApp(page);
        const id = await seed(page, { results: [6, 7, null, null], placesToPay: 1 });
        await openResults(page, id);
        for (const role of ['header', 'heeler']) {
            const legend = page.locator(`[aria-labelledby="rankings-${role}-heading"] p`).filter({ hasText: 'money positions' });
            await expect(legend).toContainText('subject to change');
            const box = await legend.boundingBox();
            expect(box.x + box.width).toBeLessThanOrEqual(320);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    });
});
