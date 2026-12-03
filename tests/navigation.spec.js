const { test, expect } = require('./fixtures');
const { openApp, navTo, seedRopers } = require('./helpers');

test.describe('Navigation', () => {
    test('loads the dashboard with empty stats', async ({ page }) => {
        await openApp(page);
        await expect(page.locator('#stat-ropers')).toHaveText('0');
        await expect(page.locator('#stat-events')).toHaveText('0');
        await expect(page.locator('#stat-runs')).toHaveText('0');
        await expect(page.locator('#recent-events')).toContainText('No events yet');
    });

    test('sidebar links switch pages and update the hash', async ({ page }) => {
        await openApp(page);
        for (const route of ['ropers', 'events', 'record', 'results', 'help', 'home']) {
            await navTo(page, route);
            await expect(page).toHaveURL(new RegExp(`#${route}$`));
            await expect(page.locator('.page.active')).toHaveCount(1);
            await expect(page.locator(`.nav-link[data-page="${route}"]`)).toHaveClass(/active/);
        }
    });

    test('unknown hash falls back to home', async ({ page }) => {
        await page.goto('/app/#not-a-page');
        await expect(page.locator('#page-home')).toHaveClass(/active/);
    });

    test('browser back button returns to the previous page', async ({ page }) => {
        await openApp(page);
        await navTo(page, 'ropers');
        await navTo(page, 'events');
        await page.goBack();
        await expect(page.locator('#page-ropers')).toHaveClass(/active/);
    });

    test('dashboard stats reflect stored data', async ({ page }) => {
        await openApp(page);
        await seedRopers(page, [
            { name: 'Header One', position: 'header' },
            { name: 'Heeler One', position: 'heeler' },
        ]);
        await navTo(page, 'ropers');
        await navTo(page, 'home');
        await expect(page.locator('#stat-ropers')).toHaveText('2');
    });

    test.describe('mobile', () => {
        test.use({ viewport: { width: 390, height: 844 } });

        test('hamburger opens the sidebar and the X closes it', async ({ page }) => {
            await openApp(page);
            const sidebar = page.locator('#sidebar');
            await expect(sidebar).toHaveClass(/-translate-x-full/);

            await page.locator('#sidebar-toggle').click();
            await expect(sidebar).not.toHaveClass(/-translate-x-full/);
            await expect(page.locator('#sidebar-overlay')).toBeVisible();

            await page.locator('#sidebar-close').click();
            await expect(sidebar).toHaveClass(/-translate-x-full/);
            await expect(page.locator('#sidebar-overlay')).toBeHidden();
        });
    });
});

test.describe('Dates', () => {
    // Event dates are stored as "YYYY-MM-DD". Anywhere west of UTC, `new Date("2026-06-15")`
    // is the evening of June 14 local time, so a naive format shows the wrong day.
    test.use({ timezoneId: 'America/Denver' });

    test('event dates display as the day they were scheduled', async ({ page }) => {
        await openApp(page);
        await page.evaluate(() =>
            window.dbHelpers.createEvent({ name: 'Mid June', date: '2026-06-15', roperIds: [], pairings: [] })
        );
        await navTo(page, 'ropers');
        await navTo(page, 'home');
        await expect(page.locator('#recent-events')).toContainText('Jun 15, 2026');
    });
});
