const { test, expect } = require('./fixtures');
const AxeBuilder = require('@axe-core/playwright').default;

const SECTIONS = [['How It Works', 'how-it-works'], ['Features', 'features'], ['Pricing', 'pricing'], ['About', 'about'], ['FAQ', 'faq']];

for (const width of [320, 375, 390, 430]) {
    test.describe(`Landing page on a ${width}px phone`, () => {
        test.use({ viewport: { width, height: 800 } });

        test('no sideways scrolling', async ({ page }) => {
            await page.goto('/');
            await page.evaluate(() => document.fonts.ready);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        });

        test('menu has every section, Demo and Open App, and Start Free stays in the bar', async ({ page }) => {
            await page.goto('/');
            await expect(page.locator('.mobile-start')).toBeVisible();
            await page.getByRole('button', { name: 'Menu' }).click();
            const nav = page.getByRole('navigation', { name: 'Main' });
            for (const [name] of SECTIONS) await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
            await expect(nav.getByRole('link', { name: 'Demo' })).toBeVisible();
            await expect(nav.getByRole('link', { name: 'Open App' })).toBeVisible();
            // Tap targets are at least 44px tall.
            for (const el of await nav.getByRole('link').all()) {
                expect((await el.boundingBox()).height).toBeGreaterThanOrEqual(44);
            }
        });

        test('section links land below the sticky header', async ({ page }) => {
            await page.goto('/');
            for (const [name, id] of SECTIONS) {
                await page.getByRole('button', { name: 'Menu' }).click();
                await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click();
                await expect(page).toHaveURL(new RegExp(`#${id}$`));
                // Wait for the smooth scroll to finish.
                await expect.poll(async () => page.evaluate((i) => Math.round(document.getElementById(i).getBoundingClientRect().top), id), { timeout: 3000 })
                    .toBe(await page.evaluate(() => Math.round(document.querySelector('.site-header').getBoundingClientRect().bottom)));
                await expect(page.locator(`#${id} h2`)).toBeInViewport();
            }
        });
    });
}

test.describe('Accessibility', () => {
    for (const [label, viewport] of [['phone', { width: 375, height: 800 }], ['desktop', { width: 1280, height: 900 }]]) {
        test(`text and buttons meet WCAG AA contrast (${label})`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await page.goto('/');
            await page.evaluate(() => document.fonts.ready);
            // Open every FAQ answer so their text is checked too.
            await page.locator('#faq details').evaluateAll((els) => els.forEach((d) => (d.open = true)));
            const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
            const fails = results.violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(' ')}: ${n.failureSummary}`));
            expect(fails, fails.join('\n')).toEqual([]);
        });
    }

    test('no other automatically detectable accessibility problems', async ({ page }) => {
        await page.goto('/');
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
        const fails = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
        expect(fails, fails.join('\n')).toEqual([]);
    });
});
