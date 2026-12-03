const { test, expect } = require('./fixtures');

// The rest of the suite blocks the service worker; these tests turn it on to check offline support.
test.use({ serviceWorkers: 'allow' });

test.describe('Offline', () => {
    test('the app and the landing page both load with no connection', async ({ page, context }) => {
        await page.goto('/app/');
        await page.waitForFunction(() => window.router && window.router.currentPage === 'home');
        // Wait for the service worker to install and take control of the page.
        await page.waitForFunction(async () => {
            await navigator.serviceWorker.ready;
            return !!navigator.serviceWorker.controller;
        });
        // A second load lets it cache the versioned script URLs it serves at runtime.
        await page.reload();
        await page.waitForFunction(() => window.router && window.router.currentPage === 'home');

        await context.setOffline(true);

        await page.goto('/app/#ropers');
        await page.waitForFunction(() => window.router && window.router.currentPage === 'ropers');
        await expect(page.locator('#page-ropers h2').first()).toBeVisible();

        // Record a run with no connection
        await page.goto('/app/#home');
        await page.waitForFunction(() => window.router && window.router.currentPage === 'home');
        const eventId = await page.evaluate(async () => {
            const h = await window.dbHelpers.addRoper({ name: 'Offline Header', position: 'header', skillLevel: 5 });
            const l = await window.dbHelpers.addRoper({ name: 'Offline Heeler', position: 'heeler', skillLevel: 5 });
            return window.dbHelpers.createEvent({
                name: 'No Signal', date: window.app.getTodayDate(), roperIds: [h, l],
                pairings: window.app.generateRoundRobinPairings([{ id: h }], [{ id: l }]),
            });
        });
        await page.goto('/app/#record');
        await page.waitForFunction(() => window.router && window.router.currentPage === 'record');
        await expect(page.locator(`#record-event-select option[value="${eventId}"]`)).toBeAttached();
        await page.locator('#record-event-select').selectOption(String(eventId));
        await page.locator('input[id^="raw-time-"]').fill('7.5');
        await page.locator('input[id^="raw-time-"]').press('Enter');
        await expect(page.locator('#record-progress')).toContainText('All 1 runs recorded');
        expect(await page.evaluate(() => window.db.runs.toArray().then((r) => r[0].time))).toBe(7.5);

        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    });
});
