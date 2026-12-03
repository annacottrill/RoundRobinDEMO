const { test, expect } = require('./fixtures');
const fs = require('fs');
const { openApp, navTo, seedEvent, confirmModal, toast, selectEvent } = require('./helpers');

const NT = 999999;

/**
 * Write results straight into the DB. `times` lines up with the runs in run order;
 * pass NT for a No Time and null to leave the run unrecorded.
 */
async function recordTimes(page, eventId, times) {
    await page.evaluate(
        async ({ eventId, times }) => {
            const runs = (await window.dbHelpers.getRunsByEvent(eventId)).sort((a, b) => a.id - b.id);
            for (let i = 0; i < times.length; i++) {
                if (times[i] === null) continue;
                await window.dbHelpers.recordRunTime(runs[i].id, {
                    rawTime: times[i] === 999999 ? null : times[i],
                    finalTime: times[i],
                    penalties: [],
                });
            }
        },
        { eventId, times }
    );
}

/** Table rows for "Header Rankings" / "Heeler Rankings". */
function rankingRows(page, heading) {
    return page
        .locator('#results-container > div')
        .filter({ has: page.getByRole('heading', { name: heading }) })
        .locator('tbody tr');
}

test.describe('Results', () => {
    let eventId;

    test.beforeEach(async ({ page }) => {
        await openApp(page);
        // Runs, in order: A&X, B&Y, A&Y, B&X
        eventId = await seedEvent(page, {
            name: 'Finals',
            headers: ['Header A', 'Header B'],
            heelers: ['Heeler X', 'Heeler Y'],
            placesToPay: 1,
        });
    });

    test('shows an empty state before any runs are recorded', async ({ page }) => {
        await navTo(page, 'results');
        await selectEvent(page, 'results-event-select', 'Finals');
        await expect(page.locator('#results-container')).toContainText('No completed runs yet.');
    });

    test('ranks by catches first, then average time', async ({ page }) => {
        await recordTimes(page, eventId, [6.0, 8.0, 7.0, NT]);
        await navTo(page, 'results');
        await selectEvent(page, 'results-event-select', 'Finals');

        await expect(page.locator('#results-event-summary')).toContainText('Paying top 1 place');

        // Header A: 2 catches, avg 6.50 — Header B: 1 catch + 1 NT, avg 8.00
        const headers = rankingRows(page, 'Header Rankings');
        await expect(headers).toHaveCount(2);
        await expect(headers.nth(0)).toContainText('Header A');
        await expect(headers.nth(0).locator('td')).toHaveText(['1', 'Header A', '2', '2', '0', '13.00s', '6.50s', '6.00s']);
        await expect(headers.nth(1).locator('td')).toHaveText(['2', 'Header B', '2', '1', '1', '8.00s', '8.00s', '8.00s']);
        await expect(headers.nth(0)).toHaveAttribute('data-money', 'true'); // money position
        await expect(headers.nth(1)).not.toHaveAttribute('data-money', 'true');

        // Heeler Y: 2 catches (avg 7.50) beats Heeler X: 1 catch even though X has the faster run
        const heelers = rankingRows(page, 'Heeler Rankings');
        await expect(heelers.nth(0)).toContainText('Heeler Y');
        await expect(heelers.nth(1)).toContainText('Heeler X');
    });

    test('ties share a rank', async ({ page }) => {
        await recordTimes(page, eventId, [6.0, 7.0, 7.0, 6.0]);
        await navTo(page, 'results');
        await selectEvent(page, 'results-event-select', 'Finals');

        // Both headers average 6.50 with 2 catches
        const headers = rankingRows(page, 'Header Rankings');
        await expect(headers.nth(0).locator('td').first()).toHaveText('1');
        await expect(headers.nth(1).locator('td').first()).toHaveText('1');
    });

    test('completing an event removes it from Record Runs, and it can be reactivated', async ({ page }) => {
        await recordTimes(page, eventId, [6.0, 8.0, 7.0, NT]);
        await navTo(page, 'results');
        await selectEvent(page, 'results-event-select', 'Finals');

        await expect(page.locator('#results-container')).toContainText('All times recorded!');
        await page.getByRole('button', { name: 'Mark as Completed' }).click();
        await expect(confirmModal(page).modal).toContainText('Complete Event?');
        await confirmModal(page).confirm();
        await expect(page.locator('#results-container')).toContainText('Final Results');
        await expect(page.locator('#results-container')).toContainText('Event completed');

        await navTo(page, 'record');
        await expect(page.locator('#record-event-select')).not.toContainText('Finals');
        await expect(page.locator('#record-event-select')).toContainText('No active events available');

        await navTo(page, 'results');
        await selectEvent(page, 'results-event-select', 'Finals');
        await page.getByRole('button', { name: 'Reactivate Event' }).click();
        await confirmModal(page).confirm();
        await expect(toast(page, 'Event reactivated!')).toBeVisible();

        await navTo(page, 'record');
        await expect(page.locator('#record-event-select')).toContainText('Finals');
    });

    test('exports results to CSV', async ({ page }) => {
        await recordTimes(page, eventId, [6.0, 8.0, 7.0, null]);
        await navTo(page, 'results');
        await selectEvent(page, 'results-event-select', 'Finals');

        const downloadPromise = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Export Results to CSV' }).click();
        const download = await downloadPromise;

        const today = await page.evaluate(() => window.app.getTodayDate());
        expect(download.suggestedFilename()).toBe(`Finals_${today}_results.csv`);

        const csv = fs.readFileSync(await download.path(), 'utf8');
        expect(csv).toContain('Event: Finals');
        expect(csv).toContain('Scoring: Time');
        // Whole numbers in the rankings print without decimals (13, not 13.00).
        expect(csv).toContain('1,"Header A",2,0,13,6.50,6');
        expect(csv).toContain('4,"Header B","Heeler X",N/A,Pending');
    });

    test('clicking a recent event on the dashboard opens its results', async ({ page }) => {
        await recordTimes(page, eventId, [6.0, null, null, null]);
        await navTo(page, 'results');
        await navTo(page, 'home');
        await page.locator('#recent-events').getByText('Finals').click();

        await expect(page.locator('#page-results')).toHaveClass(/active/);
        await expect(page.getByRole('heading', { name: 'Header Rankings' })).toBeVisible();
    });
});
