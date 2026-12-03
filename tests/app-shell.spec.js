const { test, expect } = require('./fixtures');
const AxeBuilder = require('@axe-core/playwright').default;
const { openApp, navTo, seedEvent } = require('./helpers');

const PAGES = [['home', 'Home'], ['ropers', 'Manage Ropers'], ['events', 'Manage Events'], ['record', 'Record Runs'], ['results', 'View Results'], ['help', 'Help']];

test.describe('App shell', () => {
    test('header shows the current page name', async ({ page }) => {
        await openApp(page);
        for (const [route, name] of PAGES) {
            await navTo(page, route);
            await expect(page.locator('#page-title')).toHaveText(name);
            await expect(page).toHaveTitle(`${name} | Round Robin Roping`);
            await expect(page.locator(`#sidebar .nav-link[data-page="${route}"]`)).toHaveAttribute('aria-current', 'page');
            await expect(page.locator('#sidebar .nav-link[aria-current]')).toHaveCount(1);
        }
    });

    test('sidebar shows the logo', async ({ page }) => {
        await openApp(page);
        const logo = page.locator('#sidebar img[alt="Round Robin Roping"]');
        await expect(logo).toBeVisible();
        expect(await logo.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    });

    test('connection status sits in the header and follows the connection', async ({ page, context }) => {
        await openApp(page);
        const status = page.locator('header #connection-status');
        await expect(status).toBeVisible();
        await expect(status).toHaveText('Online');
        await expect(status).toHaveAttribute('data-state', 'online');

        await context.setOffline(true);
        await expect(status).toHaveText('Offline');
        await expect(status).toHaveAttribute('data-state', 'offline');

        await context.setOffline(false);
        await expect(status).toHaveText('Online');
    });

    test('database storage is shown in the footer, not on the home page', async ({ page }) => {
        await openApp(page);
        await expect(page.locator('footer #storage-info')).toHaveText(/^Database storage: (.+ \/ .+ \(.+%\)|Not available)$/);
        await expect(page.locator('#page-home')).not.toContainText('Database Storage');
    });

    test('home cards are plain white, with no blue, green or purple treatments', async ({ page }) => {
        await openApp(page);
        const cards = page.locator('#page-home .grid > div');
        await expect(cards).toHaveCount(3);
        for (const card of await cards.all()) {
            expect(await card.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
            expect(await card.evaluate((el) => el.outerHTML)).not.toMatch(/(blue|green|purple)-\d/);
        }
    });

    test('new users get a starting point: create an event', async ({ page }) => {
        await openApp(page);
        const empty = page.locator('#recent-events');
        await expect(empty).toContainText('No events yet');
        await empty.getByRole('button', { name: 'Create Event' }).click();
        await expect(page.locator('#page-events')).toHaveClass(/active/);
    });

    test('dashboard cards have teal icons', async ({ page }) => {
        await openApp(page);
        await expect(page.locator('#page-home .grid > div svg.text-brand-teal')).toHaveCount(3);
    });

    test('recent events: pale blue badge for active, green for completed', async ({ page }) => {
        await openApp(page);
        await seedEvent(page, { name: 'Active One', headers: ['H1'], heelers: ['E1'] });
        const doneId = await seedEvent(page, { name: 'Done One', headers: ['H2'], heelers: ['E2'] });
        await page.evaluate((id) => window.dbHelpers.completeEvent ? window.dbHelpers.completeEvent(id) : window.dbHelpers.updateEvent(id, { status: 'completed' }), doneId);
        await navTo(page, 'ropers');
        await navTo(page, 'home');
        const active = page.locator('#recent-events > div', { hasText: 'Active One' }).getByText('Active', { exact: true });
        const done = page.locator('#recent-events > div', { hasText: 'Done One' }).getByText('Completed', { exact: true });
        await expect(active).toHaveClass(/bg-brand-pale/);
        await expect(done).toHaveClass(/bg-green-100/);
    });
});

for (const [label, viewport] of [['phone', { width: 375, height: 800 }], ['tablet', { width: 768, height: 1024 }], ['desktop', { width: 1280, height: 900 }]]) {
    test.describe(`App shell on ${label}`, () => {
        test.use({ viewport });

        test('no sideways scrolling, and the header stays usable', async ({ page }) => {
            await openApp(page);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
            await expect(page.locator('#page-title')).toBeVisible();
            await expect(page.locator('#connection-status')).toBeVisible();
            if (viewport.width < 1024) {
                // Phones and tablets open the sidebar from the header
                await page.getByRole('button', { name: 'Open menu' }).click();
                await page.locator('#sidebar .nav-link[data-page="ropers"]').click();
                await expect(page.locator('#page-title')).toHaveText('Manage Ropers');
            } else {
                await expect(page.locator('#sidebar')).toBeInViewport();
            }
        });

        test('home page meets WCAG AA contrast', async ({ page }) => {
            await openApp(page);
            await seedEvent(page, { name: 'Contrast Check', headers: ['H1'], heelers: ['E1'] });
            // Reload the home page so the seeded event shows (the sidebar is hidden on small screens)
            await page.evaluate(() => window.router.navigate('help'));
            await page.waitForFunction(() => window.router.currentPage === 'help');
            await page.evaluate(() => window.router.navigate('home'));
            await expect(page.locator('#recent-events')).toContainText('Contrast Check');
            // Let the page fade-in animation finish so colors are measured at full opacity
            await page.waitForTimeout(400);
            await page.evaluate(() => document.fonts.ready);
            const results = await new AxeBuilder({ page }).include('#app').withRules(['color-contrast']).analyze();
            const fails = results.violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(' ')}: ${n.failureSummary}`));
            expect(fails, fails.join('\n')).toEqual([]);
        });
    });
}
