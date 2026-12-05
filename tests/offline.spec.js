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

        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const logo = page.locator('.site-header img');
        await expect.poll(() => logo.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    });
});
