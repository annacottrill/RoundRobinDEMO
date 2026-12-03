// Home dashboard statistics: Active Events counts active events only (completed and completed-early
// events are excluded) and follows creating, completing, reactivating and deleting events.
const { test, expect } = require('./fixtures');
const { openApp } = require('./helpers');

/** Complete or reactivate through the app's own helper, confirming its dialog like a coordinator. */
async function viaDialog(page, fn, id) {
    const done = page.evaluate(([fn, id]) => window.app[fn](id), [fn, id]);
    await page.locator('#confirm-modal-confirm').click();
    expect(await done).toBe(true);
}

async function seed(page) {
    await openApp(page);
    const ids = await page.evaluate(async () => {
        const h = [{ id: await window.dbHelpers.addRoper({ name: 'Hank', position: 'header', skillLevel: 5 }) }];
        const e = [
            { id: await window.dbHelpers.addRoper({ name: 'Earl', position: 'heeler', skillLevel: 5 }) },
            { id: await window.dbHelpers.addRoper({ name: 'Ed', position: 'heeler', skillLevel: 5 }) },
        ];
        await window.dbHelpers.addRoper({ name: 'Gone', position: 'heeler', skillLevel: 5 }).then((id) => window.dbHelpers.deleteRoper(id));
        const make = (name) => window.dbHelpers.createEvent({
            name, date: window.app.getTodayDate(), roperIds: [...h, ...e].map((r) => r.id),
            pairings: window.app.generateRoundRobinPairings(h, e),
        });
        const ids = { a: await make('Active One'), b: await make('Active Two'), done: await make('Finished'), early: await make('Ended Early') };
        // A fully recorded completed event, and one completed early with a run outstanding
        for (const run of await window.dbHelpers.getRunsByEvent(ids.done)) {
            await window.dbHelpers.recordRunTime(run.id, { rawTime: 6, finalTime: 6, penalties: [] });
        }
        const earlyRuns = await window.dbHelpers.getRunsByEvent(ids.early);
        await window.dbHelpers.recordRunTime(earlyRuns[0].id, { rawTime: 6, finalTime: 6, penalties: [] });
        return ids;
    });
    await viaDialog(page, 'completeEvent', ids.done);
    await viaDialog(page, 'completeEvent', ids.early);   // completed early: a run is still outstanding
    return ids;
}

/** Arrive at Home from another page (pages load once per visit, like a coordinator coming back). */
async function home(page) {
    await page.evaluate(() => window.router.navigate('help'));
    await page.waitForFunction(() => window.router.currentPage === 'help');
    await page.evaluate(() => window.router.navigate('home'));
    await page.waitForFunction(() => window.router.currentPage === 'home');
}

test.describe('Home dashboard', () => {
    test('Active Events excludes completed and completed-early events; other statistics keep their meaning', async ({ page }) => {
        await seed(page);
        await home(page);
        await expect(page.locator('#stat-events')).toHaveText('2');
        await expect(page.locator('#stat-ropers')).toHaveText('3');   // deleted ropers aren't counted
        await expect(page.locator('#stat-runs')).toHaveText('8');     // every run in every event's draw (4 events x 2)
        await expect(page.locator('#stat-events').locator('xpath=..')).toContainText('Active Events');
    });

    test('the count follows completing, reactivating, creating and deleting events', async ({ page }) => {
        const ids = await seed(page);
        const count = async (expected) => { await home(page); await expect(page.locator('#stat-events')).toHaveText(String(expected)); };
        await count(2);
        await viaDialog(page, 'completeEvent', ids.a);                             // complete (early)
        await count(1);
        await viaDialog(page, 'reactivateEvent', ids.early);                       // reactivate
        await count(2);
        await page.evaluate(async () => {                                          // create
            const ropers = await window.dbHelpers.getAllRopers();
            const h = ropers.filter((r) => r.position === 'header'), e = ropers.filter((r) => r.position === 'heeler');
            await window.dbHelpers.createEvent({ name: 'New', date: window.app.getTodayDate(), roperIds: [...h, ...e].map((r) => r.id), pairings: window.app.generateRoundRobinPairings(h, e) });
        });
        await count(3);
        await page.evaluate((id) => window.dbHelpers.deleteEvent(id), ids.b);    // delete an active event
        await count(2);
        await page.evaluate((id) => window.dbHelpers.deleteEvent(id), ids.done); // deleting a completed one changes nothing
        await count(2);
    });

    test('completing an event from View Results updates the count when you return Home', async ({ page }) => {
        const ids = await seed(page);
        await page.evaluate((id) => window.app.navigateAndSelect('results', 'results-event-select', id), ids.a);
        await page.waitForFunction(() => window.router.currentPage === 'results');
        await page.getByRole('button', { name: 'Mark as Completed' }).click();
        await page.locator('#confirm-modal-confirm').click();
        await expect(page.getByRole('button', { name: 'Reactivate Event' })).toBeVisible();
        await page.locator('#sidebar .nav-link[data-page="home"]').click();
        await expect(page.locator('#stat-events')).toHaveText('1');
    });
});
