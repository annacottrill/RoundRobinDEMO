const { test, expect } = require('./fixtures');

test.describe('Landing page', () => {
    test('shows the marketing page at the site root', async ({ page }) => {
        await page.goto('/');
        await expect(page).toHaveURL(/\/$/);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Less paperwork. More roping.');
        // The approved logo file actually loads.
        const logo = page.locator('.site-header img[alt="Round Robin Roping"]');
        await expect(logo).toBeVisible();
        expect(await logo.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    });

    test('every "Start" call to action goes to the app', async ({ page }) => {
        await page.goto('/');
        const starts = page.locator('a', { hasText: /^Start/ });
        expect(await starts.count()).toBeGreaterThanOrEqual(5);
        for (const href of await starts.evaluateAll((els) => els.map((a) => a.getAttribute('href')))) {
            expect(href).toBe('/app/');
        }
        await page.getByRole('link', { name: 'Start Your First Event Free' }).first().click();
        await expect(page).toHaveURL(/\/app\/$/);
        await page.waitForFunction(() => window.router && window.router.currentPage === 'home');
    });

    test('returning customers can open the app from the header', async ({ page }) => {
        await page.goto('/');
        const openApp = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Open App' });
        await expect(openApp).toBeVisible();
        await expect(openApp).toHaveAttribute('href', '/app/');
        await openApp.click();
        await expect(page).toHaveURL(/\/app\/$/);
        await page.waitForFunction(() => window.router && window.router.currentPage === 'home');
    });

    test('returning customers can open the app from the phone menu', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/');
        await page.getByRole('button', { name: 'Menu' }).click();
        await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Open App' })).toBeVisible();
    });

    test('demo links go to the demo placeholder page', async ({ page }) => {
        await page.goto('/');
        const demos = page.locator('a', { hasText: /Demo$/ });
        expect(await demos.count()).toBeGreaterThanOrEqual(4);
        for (const href of await demos.evaluateAll((els) => els.map((a) => a.getAttribute('href')))) {
            expect(href).toBe('/demo/');
        }
        await page.getByRole('link', { name: 'Try the Demo' }).first().click();
        await expect(page).toHaveURL(/\/demo\/$/);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Demo coming soon');
    });

    test('nav links jump to their sections', async ({ page }) => {
        await page.goto('/');
        for (const [name, id] of [['How It Works', 'how-it-works'], ['Features', 'features'], ['Pricing', 'pricing'], ['About', 'about'], ['FAQ', 'faq']]) {
            await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
            await expect(page).toHaveURL(new RegExp(`#${id}$`));
            await expect(page.locator(`#${id} h2`)).toBeInViewport();
        }
    });

    test('FAQ answers start collapsed and open from the keyboard', async ({ page }) => {
        await page.goto('/');
        const items = page.locator('#faq details');
        await expect(items).toHaveCount(7);
        expect(await items.evaluateAll((els) => els.filter((d) => d.open).length)).toBe(0);
        await expect(page.getByText('Both timed and points-based round robins are supported.')).toBeHidden();

        await page.locator('#faq summary', { hasText: 'What scoring formats are supported?' }).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByText('Both timed and points-based round robins are supported.')).toBeVisible();
        await page.keyboard.press('Enter');
        await expect(page.getByText('Both timed and points-based round robins are supported.')).toBeHidden();
    });

    for (const width of [320, 375, 768, 1280]) {
        test(`no sideways scrolling at ${width}px wide`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await page.goto('/');
            await page.evaluate(() => document.fonts.ready);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        });
    }

    test('phone menu opens, closes with Escape, and closes after picking a link', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/');
        const toggle = page.getByRole('button', { name: 'Menu' });
        const nav = page.getByRole('navigation', { name: 'Main' });
        await expect(nav).toBeHidden();
        await expect(page.locator('.mobile-start')).toBeVisible();

        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(nav).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(nav).toBeHidden();
        await expect(toggle).toBeFocused();

        await toggle.click();
        await nav.getByRole('link', { name: 'Pricing' }).click();
        await expect(nav).toBeHidden();
        await expect(page.locator('#pricing h2')).toBeInViewport();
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
        await page.goto('/#pricing');
        await expect(page).toHaveURL(/\/#pricing$/);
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
