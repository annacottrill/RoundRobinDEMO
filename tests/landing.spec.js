const { test, expect } = require('./fixtures');

test.describe('Landing page', () => {
    test('shows the marketing page at the site root', async ({ page }) => {
        await page.goto('/');
        await expect(page).toHaveURL(/\/$/);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Open the app' }).first()).toHaveAttribute('href', '/app/');
    });

    test('"Open the app" goes to the app', async ({ page }) => {
        await page.goto('/');
        await page.getByRole('link', { name: 'Open the app' }).first().click();
        await expect(page).toHaveURL(/\/app\/$/);
        await page.waitForFunction(() => window.router && window.router.currentPage === 'home');
    });

    test('/app without a trailing slash still loads the app', async ({ page }) => {
        await page.goto('/app');
        await expect(page).toHaveURL(/\/app\/$/);
        await page.waitForFunction(() => window.router && window.router.currentPage === 'home');
    });

    test('old app bookmarks like /#record open that page in the app', async ({ page }) => {
        await page.goto('/#record');
        await expect(page).toHaveURL(/\/app\/#record$/);
        await page.waitForFunction(() => window.router && window.router.currentPage === 'record');
    });

    test('other hashes on the landing page are left alone', async ({ page }) => {
        await page.goto('/#features-heading');
        await expect(page).toHaveURL(/\/#features-heading$/);
    });

    test('an installed app that still opens "/" goes straight into the app', async ({ page }) => {
        // Pretend we're running as an installed (standalone) app, which older installs start at "/".
        await page.addInitScript(() => {
            const real = window.matchMedia.bind(window);
            window.matchMedia = (query) =>
                query.includes('display-mode: standalone')
                    ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} }
                    : real(query);
        });
        await page.goto('/');
        await expect(page).toHaveURL(/\/app\/$/);
        await page.waitForFunction(() => window.router && window.router.currentPage === 'home');
    });

    test('data saved in the app is still there after the move', async ({ page }) => {
        // IndexedDB belongs to the whole site, not a folder, so moving the app keeps everyone's data.
        await page.goto('/');
        await page.evaluate(
            () =>
                new Promise((resolve, reject) => {
                    // Create the database the way the app did when it lived at "/".
                    const s = document.createElement('script');
                    s.src = 'https://unpkg.com/dexie@3.2.4/dist/dexie.js';
                    s.onload = resolve;
                    s.onerror = reject;
                    document.head.appendChild(s);
                })
        );
        await page.evaluate(async () => {
            const db = new window.Dexie('RoundRobinRopingDB');
            db.version(6).stores({
                ropers: '++id, name, position, skillLevel',
                events: '++id, name, date, createdAt',
                runs: '++id, eventId, headerId, heelerId, time, round',
            });
            await db.ropers.add({ name: 'Saved Before Move', position: 'header', skillLevel: 5, deleted: false });
            db.close();
        });

        await page.goto('/app/#ropers');
        await expect(page.locator('#ropers-list')).toContainText('Saved Before Move');
    });
});
