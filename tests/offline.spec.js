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

        // View the results and export them with no connection
        await page.locator('#see-results-btn').click();
        await expect(page.locator('#results-event-select')).toHaveValue(String(eventId));
        await expect(page.locator('[aria-labelledby="rankings-header-heading"] tbody tr')).toContainText('Offline Header');
        const download = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Export Results to CSV' }).click();
        const csv = require('fs').readFileSync(await (await download).path(), 'utf8');
        expect(csv).toContain('1,"Offline Header",1,0,7.50,7.50,7.50');

        // Complete and reactivate with no connection
        await page.locator('#results-status').getByRole('button', { name: 'Mark as Completed' }).click();
        await page.getByRole('alertdialog', { name: 'Complete Event?' }).getByRole('button', { name: 'Complete Event' }).click();
        await expect(page.locator('#results-status')).toHaveAttribute('data-state', 'completed');
        await page.locator('#results-status').getByRole('button', { name: 'Reactivate Event' }).click();
        await page.getByRole('alertdialog', { name: 'Reactivate Event?' }).getByRole('button', { name: 'Reactivate Event' }).click();
        await expect(page.locator('#results-status')).toHaveAttribute('data-state', 'ready');

        // Help is available offline too
        await page.goto('/app/#help');
        await page.waitForFunction(() => window.router && window.router.currentPage === 'help');
        await expect(page.locator('#page-help')).toContainText('Help & Getting Started');
        await page.locator('#help-faq-button').click();
        await expect(page.locator('#help-faq-content')).toBeVisible();
        await expect(page.locator('#help-faq-content .rr-faq-group')).toHaveCount(4);
        // Quick Start opens the guide step in place, with no connection
        await page.locator('#page-help .rr-quick-card').nth(2).click();
        await expect(page.locator('#help-step-record')).toBeFocused();
        await expect(page.locator('#help-faq-content')).toBeHidden();

        // Home counts the reactivated event as active
        await page.goto('/app/#home');
        await page.waitForFunction(() => window.router && window.router.currentPage === 'home');
        await expect(page.locator('#stat-events')).toHaveText('1');

        // The recorded event's scoring settings are locked, and information icons work by keyboard
        await page.goto('/app/#events');
        await page.waitForFunction(() => window.router && window.router.currentPage === 'events');
        await page.getByRole('tab', { name: 'Manage Existing Events' }).click();
        await page.locator('#modify-event-select').selectOption(String(eventId));
        await expect(page.locator('#modify-scoring-locked-note')).toBeVisible();
        await expect(page.locator('input[name="modify-event-scoring-type"][value="points"]')).toBeDisabled();
        await page.locator('#page-events .tooltip[aria-label="More information: Select an Event"]').focus();
        await expect(page.locator('#rr-tooltip')).toHaveClass(/visible/);
        await page.keyboard.press('Escape');
        await expect(page.locator('#rr-tooltip')).not.toHaveClass(/visible/);

        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    });
});
