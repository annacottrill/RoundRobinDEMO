// Layout, responsive and accessibility checks for Manage Ropers (behaviour is covered in ropers.spec.js).
const { test, expect } = require('./fixtures');
const AxeBuilder = require('@axe-core/playwright').default;
const { openApp, seedRopers } = require('./helpers');

async function openWithRopers(page) {
    await openApp(page);
    await seedRopers(page, [
        { name: 'Jake Thompson', position: 'header', skillLevel: 8 },
        { name: 'Sarah Martinez', position: 'heeler', skillLevel: 6 },
        { name: 'Jordan Smith', position: 'header', skillLevel: 4 },
    ]);
    await page.evaluate(() => window.router.navigate('ropers'));
    await page.waitForFunction(() => window.router.currentPage === 'ropers');
    await expect(page.locator('#ropers-list h4')).toHaveCount(3);
    await page.waitForTimeout(350); // let the page fade-in finish before measuring colors
}

const rows = (page) => page.locator('#ropers-list > div');

test.describe('Manage Ropers layout', () => {
    test('no duplicate page heading; Add New Roper and All Ropers are separate cards', async ({ page }) => {
        await openWithRopers(page);
        await expect(page.locator('#page-title')).toHaveText('Manage Ropers');
        await expect(page.locator('#page-ropers').getByRole('heading', { name: 'Manage Ropers' })).toHaveCount(0);
        await expect(page.locator('#page-ropers .rr-card').filter({ hasText: 'Add New Roper' })).toHaveCount(1);
        await expect(page.locator('#page-ropers .rr-card').filter({ hasText: 'All Ropers' })).toHaveCount(1);
    });

    test('shows a roper count, updated while searching', async ({ page }) => {
        await openWithRopers(page);
        await expect(page.locator('#ropers-count')).toHaveText('3 ropers');
        await page.locator('#ropers-search').fill('j');
        await expect(page.locator('#ropers-count')).toHaveText('2 of 3 ropers');
    });

    test('Header and Heeler badges look different', async ({ page }) => {
        await openWithRopers(page);
        const header = rows(page).filter({ hasText: 'Jake Thompson' }).getByText('Header', { exact: true });
        const heeler = rows(page).filter({ hasText: 'Sarah Martinez' }).getByText('Heeler', { exact: true });
        const bg = (l) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(await bg(header)).not.toBe(await bg(heeler));
    });

    test('rows are separated by borders, not gray backgrounds', async ({ page }) => {
        await openWithRopers(page);
        for (const row of await rows(page).all()) {
            expect(await row.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
        }
        expect(await rows(page).nth(1).evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('1px');
    });

    test('empty state matches the Home page style', async ({ page }) => {
        await openApp(page, 'ropers');
        await expect(page.locator('#ropers-list .rr-empty-state')).toContainText('No ropers added yet');
        await expect(page.locator('#ropers-count')).toHaveText('');
    });
});

for (const [label, viewport] of [['phone', { width: 375, height: 812 }], ['small phone', { width: 320, height: 640 }], ['tablet', { width: 768, height: 1024 }], ['desktop', { width: 1280, height: 900 }]]) {
    test.describe(`Manage Ropers on ${label}`, () => {
        test.use({ viewport });

        test('no sideways scrolling; form, rows and buttons fit', async ({ page }) => {
            await openWithRopers(page);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);

            const name = await page.locator('#roper-name').boundingBox();
            const skill = await page.locator('#roper-skill').boundingBox();
            if (viewport.width >= 768) {
                expect(Math.abs(name.y - skill.y)).toBeLessThan(2); // fields in one row
            } else {
                expect(skill.y).toBeGreaterThan(name.y + name.height); // fields stacked
            }

            // Touch targets: at least 44px tall on phones and tablets
            const minHeight = viewport.width < 640 ? 44 : 36;
            for (const btn of [page.locator('#add-roper-form button[type="submit"]'), rows(page).first().getByRole('button', { name: /Edit/ }), rows(page).first().getByRole('button', { name: /Delete/ })]) {
                const box = await btn.boundingBox();
                expect(box.height).toBeGreaterThanOrEqual(minHeight);
                expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
            }
        });

        test('meets WCAG AA (contrast, labels, names), including the edit form', async ({ page }) => {
            await openWithRopers(page);
            await rows(page).first().getByRole('button', { name: /Edit/ }).click();
            await expect(page.locator('#edit-roper-section')).toBeVisible();
            const results = await new AxeBuilder({ page }).include('#page-ropers').withTags(['wcag2a', 'wcag2aa']).analyze();
            const fails = results.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}: ${n.failureSummary}`));
            expect(fails, fails.join('\n')).toEqual([]);
        });
    });
}

test.describe('Manage Ropers keyboard use', () => {
    test('a roper can be added using only the keyboard', async ({ page }) => {
        await openApp(page, 'ropers');
        await page.locator('#roper-name').focus();
        await page.keyboard.type('Keyboard Kim');
        await page.keyboard.press('Tab');
        await expect(page.locator('#roper-position')).toBeFocused();
        await page.locator('#roper-position').selectOption('heeler'); // native select, opened from the keyboard in real browsers
        await page.keyboard.press('Tab');
        await expect(page.locator('#roper-skill')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.locator('#add-roper-form button[type="submit"]')).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(rows(page).filter({ hasText: 'Keyboard Kim' })).toHaveCount(1);
    });

    test('row buttons show a visible focus ring and have descriptive names', async ({ page }) => {
        await openWithRopers(page);
        const edit = rows(page).first().getByRole('button', { name: 'Edit Jake Thompson' });
        await expect(edit).toBeVisible();
        await expect(rows(page).first().getByRole('button', { name: 'Delete Jake Thompson' })).toBeVisible();
        await page.locator('#ropers-search').focus();
        await page.keyboard.press('Tab');
        await expect(edit).toBeFocused();
        expect(await edit.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none');
    });
});
