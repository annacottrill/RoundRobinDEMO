// Help page: structure, Quick Start navigation, section and FAQ accordions, content accuracy,
// responsive layout, accessibility and offline availability.
const { test, expect } = require('./fixtures');
const AxeBuilder = require('@axe-core/playwright').default;
const { openApp } = require('./helpers');

const SECTIONS = [
    ['guide', 'Step-by-Step Guide'],
    ['pages', 'Page Reference Guide'],
    ['faq', 'Frequently Asked Questions'],
    ['tips', 'Tips for Event Day'],
];
const help = (page) => page.locator('#page-help');
const toggle = (page, id) => page.locator(`#help-${id}-button`);
const content = (page, id) => page.locator(`#help-${id}-content`);

test.describe('Help page', () => {
    test.beforeEach(async ({ page }) => {
        await openApp(page, 'help');
    });

    test('heading, subtitle, introduction and closing card', async ({ page }) => {
        await expect(help(page).getByRole('heading', { level: 2, name: 'Help & Getting Started' })).toBeVisible();
        await expect(help(page)).toContainText('Everything you need to run your round robin with confidence.');
        await expect(help(page).getByRole('heading', { name: 'New to Round Robin Roping?' })).toBeVisible();
        await expect(help(page)).toContainText("Every header ropes with every heeler. We'll handle the draw, scoring and standings so you can focus on running your event.");
        await expect(help(page).getByRole('heading', { name: 'Still need help?' })).toBeVisible();
        await expect(help(page)).toContainText('Tap them on a phone or tablet, hover over them with a mouse, or press Tab to reach them with a keyboard. Press Escape to close one.');
        await expect(help(page)).not.toContainText('@');                   // no invented support email
    });

    const QUICK = [['ropers', 'Add Your Ropers', 'Add your ropers'], ['events', 'Create an Event', 'Create an event'],
        ['record', 'Record Runs', 'Record runs'], ['results', 'View Results', 'Review results']];

    /** After a Quick Start card: still on Help, guide open (others closed), its step in view and focused. */
    async function expectStepShown(page, step) {
        await expect(toggle(page, 'guide')).toHaveAttribute('aria-expanded', 'true');
        await expect(content(page, 'guide')).toBeVisible();
        for (const [id] of SECTIONS.filter(([id]) => id !== 'guide')) {
            await expect(toggle(page, id)).toHaveAttribute('aria-expanded', 'false');
            await expect(content(page, id)).toBeHidden();
        }
        const heading = page.locator(`#help-step-${step}`);
        await expect(heading).toBeFocused();
        // The scroll has finished (no movement between two frames) with the step at the top of the
        // screen, or the page bottom reached. Checked every animation frame, so the next action never
        // starts while a smooth scroll is still running.
        await page.waitForFunction((id) => {
            const y = scrollY;
            const settled = window.__helpLastY === y;
            window.__helpLastY = y;
            const top = document.getElementById(id).getBoundingClientRect().top;
            const atBottom = Math.ceil(y + innerHeight) >= document.documentElement.scrollHeight;
            return settled && top >= 0 && (Math.abs(top - 16) < 3 || atBottom);
        }, `help-step-${step}`, { polling: 'raf' });
        await expect(heading).toBeInViewport();
        expect(await page.evaluate(() => window.router.currentPage)).toBe('help');
        expect(await page.evaluate(() => location.hash)).toBe('#help');
    }

    for (const [i, [step, title, stepTitle]] of QUICK.entries()) {
        test(`Quick Start card ${i + 1} (${title}) opens step ${i + 1} of the guide, by mouse and keyboard`, async ({ page }) => {
            const card = help(page).locator('.rr-quick-card').nth(i);
            await expect(card).toContainText(`${i + 1}`);
            await expect(card).toContainText(title);
            await expect(card).toHaveJSProperty('tagName', 'BUTTON');
            await expect(page.locator(`#help-step-${step}`)).toHaveText(stepTitle);
            // Another section open first: the card closes it
            await toggle(page, 'faq').click();
            await card.click();
            await expectStepShown(page, step);

            // Keyboard: collapse everything, scroll back up, then Tab to the card and press Enter
            await toggle(page, 'guide').click();
            await page.evaluate(() => window.scrollTo(0, 0));
            await card.focus();
            await page.keyboard.press('Shift+Tab');
            await page.keyboard.press('Tab');
            await expect(card).toBeFocused();
            expect(await card.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none'); // focus ring
            await page.keyboard.press('Enter');
            await expectStepShown(page, step);

            // Space works too, and the guide stays open when it already is
            await card.focus();
            await page.keyboard.press(' ');
            await expectStepShown(page, step);
        });
    }

    test('the instructions and Page Reference Guide still link to the app pages', async ({ page }) => {
        await help(page).locator('.rr-quick-card').nth(1).click();
        await expect(content(page, 'guide').getByRole('link', { name: 'Manage Events' }).first()).toHaveAttribute('href', '#events');
        await toggle(page, 'pages').click();
        await expect(content(page, 'pages').getByRole('link', { name: 'Open Record Runs' })).toHaveAttribute('href', '#record');
    });

    test('the four sections start collapsed and open one at a time', async ({ page }) => {
        for (const [id, title] of SECTIONS) {
            await expect(toggle(page, id)).toContainText(title);
            await expect(toggle(page, id)).toHaveAttribute('aria-expanded', 'false');
            await expect(content(page, id)).toBeHidden();
        }
        await toggle(page, 'guide').click();
        await expect(toggle(page, 'guide')).toHaveAttribute('aria-expanded', 'true');
        await expect(content(page, 'guide')).toBeVisible();
        await toggle(page, 'faq').click();
        await expect(content(page, 'faq')).toBeVisible();
        await expect(content(page, 'guide')).toBeHidden();
        await expect(toggle(page, 'guide')).toHaveAttribute('aria-expanded', 'false');
        await toggle(page, 'faq').click();
        await expect(content(page, 'faq')).toBeHidden();
    });

    test('sections open from the keyboard', async ({ page }) => {
        await toggle(page, 'tips').focus();
        await page.keyboard.press('Enter');
        await expect(content(page, 'tips')).toBeVisible();
        await page.keyboard.press(' ');
        await expect(content(page, 'tips')).toBeHidden();
    });

    test('FAQ questions are individually collapsed and several can be open', async ({ page }) => {
        await toggle(page, 'faq').click();
        const items = content(page, 'faq').locator('details.rr-faq');
        expect(await items.count()).toBeGreaterThanOrEqual(12);
        expect(await items.evaluateAll((els) => els.filter((d) => d.open).length)).toBe(0);
        await items.nth(0).locator('summary').click();
        await items.nth(3).locator('summary').focus();
        await page.keyboard.press('Enter');
        expect(await items.evaluateAll((els) => els.map((d) => d.open))).toEqual(
            Array.from({ length: await items.count() }, (_, i) => i === 0 || i === 3));
        // Group headings
        for (const group of ['Scoring and results', 'Events', 'Ropers', 'Your data']) {
            await expect(content(page, 'faq').getByRole('heading', { name: group, exact: true })).toBeVisible();
        }
    });

    test('step-by-step guide covers the whole event and links to each page', async ({ page }) => {
        await toggle(page, 'guide').click();
        const steps = content(page, 'guide').locator('.rr-step-title');
        await expect(steps).toHaveText(['Add your ropers', 'Create an event', 'Record runs', 'Review results', 'Complete the event']);
        await content(page, 'guide').getByRole('link', { name: 'Manage Events' }).first().click();
        await page.waitForFunction(() => window.router.currentPage === 'events');
    });

    test('page reference has a card and link for every page', async ({ page }) => {
        await toggle(page, 'pages').click();
        for (const [href, name] of [['home', 'Home'], ['ropers', 'Manage Ropers'], ['events', 'Manage Events'], ['record', 'Record Runs'], ['results', 'View Results']]) {
            await expect(content(page, 'pages').getByRole('heading', { name, exact: true })).toBeVisible();
            await expect(content(page, 'pages').getByRole('link', { name: `Open ${name}` })).toHaveAttribute('href', `#${href}`);
        }
    });

    test('content matches the current app (audit)', async ({ page }) => {
        const text = await help(page).textContent();
        // Plain language, no technical jargon
        for (const jargon of ['PWA', 'IndexedDB', 'database', 'Progressive Web App']) expect(text).not.toContain(jargon);
        // Current labels and behaviour
        for (const phrase of [
            'Time events are ranked by most catches, then by fastest average time',
            'Best time is shown for information only and does not break ties',
            'Points ranking rules may be refined in a future update',
            'Reactivate Event', 'Complete Event Early', 'Export CSV', 'Generate Event', 'Begin Event',
            'Enter time', 'Enter score', 'Unsaved', 'Up next', 'Preliminary Results', 'Ready to Finalize', 'Final Results',
            'type DELETE', 'Event Not Started', 'Tips for Event Day',
        ]) expect(text, phrase).toContain(phrase);
        // Outdated statements are gone
        for (const outdated of ['Mark as Active', 'Optionally set the event date', 'check the penalty boxes', 'Pro Tips',
            'lowest total time wins', 'up to 10 ropers', 'without affecting existing events', 'scroll to the bottom']) {
            expect(text, outdated).not.toContain(outdated);
        }
        // Red is only used for the destructive Clear All Data warning
        await expect(help(page).locator('.rr-callout-danger')).toHaveCount(1);
        await expect(help(page).locator('.rr-callout-danger')).toContainText("can't be undone");
    });
});

for (const [label, viewport] of [['small phone', { width: 320, height: 700 }], ['phone', { width: 375, height: 812 }], ['tablet', { width: 768, height: 1024 }], ['desktop', { width: 1280, height: 900 }]]) {
    test.describe(`Help on ${label}`, () => {
        test.use({ viewport });

        test('no sideways scrolling with any section open; Quick Start stays compact', async ({ page }) => {
            await openApp(page, 'help');
            const cards = help(page).locator('.rr-quick-card');
            const first = await cards.nth(0).boundingBox();
            const second = await cards.nth(1).boundingBox();
            expect(Math.abs(first.y - second.y)).toBeLessThan(2);   // at least two per row
            for (const [id] of SECTIONS) {
                await toggle(page, id).click();
                if (id === 'faq') await content(page, 'faq').locator('summary').evaluateAll((s) => s.forEach((x) => x.parentElement.open = true));
                expect(await page.evaluate(() => document.documentElement.scrollWidth), id).toBeLessThanOrEqual(viewport.width);
            }
        });

        test('meets WCAG AA in every section', async ({ page }) => {
            await openApp(page, 'help');
            const check = async () => {
                await page.waitForTimeout(350);
                const r = await new AxeBuilder({ page }).include('#page-help').withTags(['wcag2a', 'wcag2aa']).analyze();
                const fails = r.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}: ${n.failureSummary}`));
                expect(fails, fails.join('\n')).toEqual([]);
            };
            await check();
            for (const [id] of SECTIONS) {
                await toggle(page, id).click();
                if (id === 'faq') await content(page, 'faq').locator('summary').evaluateAll((s) => s.forEach((x) => x.parentElement.open = true));
                await check();
            }
        });
    });
}

test.describe('Help refinements', () => {
    test('FAQ categories are separate bordered groups with tinted headers and lighter questions', async ({ page }) => {
        await openApp(page, 'help');
        await toggle(page, 'faq').click();
        const groups = content(page, 'faq').locator('.rr-faq-group');
        await expect(groups).toHaveCount(4);
        const style = (loc, props) => loc.evaluate((el, p) => Object.fromEntries(p.map((k) => [k, getComputedStyle(el)[k]])), props);
        const boxes = [];
        for (let g = 0; g < 4; g++) {
            const group = groups.nth(g);
            const gs = await style(group, ['borderTopWidth', 'borderTopLeftRadius']);
            expect(gs.borderTopWidth).toBe('1px');
            expect(parseFloat(gs.borderTopLeftRadius)).toBeGreaterThan(0);
            // Header: pale-blue tint, petrol text, an icon
            const title = group.locator('.rr-faq-group-title');
            const ts = await style(title, ['backgroundColor', 'color', 'fontWeight']);
            expect(ts.backgroundColor).not.toMatch(/rgba?\(255, 255, 255|rgba\(0, 0, 0, 0\)/);
            expect(ts.color).toBe('rgb(24, 52, 62)');
            await expect(title.locator('svg')).toHaveCount(1);
            // Questions: white rows, lighter than the header, still divided
            const summary = group.locator('details.rr-faq > summary').first();
            const ss = await style(summary, ['fontWeight']);
            expect(Number(ss.fontWeight)).toBeLessThan(Number(ts.fontWeight));
            expect((await style(group.locator('.rr-faq-list'), ['backgroundColor'])).backgroundColor).toBe('rgb(255, 255, 255)');
            if (await group.locator('details.rr-faq').count() > 1) {
                expect((await style(group.locator('details.rr-faq').nth(1), ['borderTopWidth'])).borderTopWidth).toBe('1px');
            }
            await expect(group.locator('.rr-faq-chevron').first()).toBeVisible();
            boxes.push(await group.boundingBox());
        }
        for (let g = 1; g < 4; g++) expect(boxes[g].y - (boxes[g - 1].y + boxes[g - 1].height)).toBeGreaterThanOrEqual(12); // spacing
        // Several questions open at once, across groups
        await groups.nth(0).locator('summary').first().click();
        await groups.nth(2).locator('summary').first().click();
        await expect(groups.nth(0).locator('details').first()).toHaveJSProperty('open', true);
        await expect(groups.nth(2).locator('details').first()).toHaveJSProperty('open', true);
        // Clear All Data keeps its red warning
        await groups.nth(3).getByText('How do I clear all data?').click();
        await expect(groups.nth(3).locator('.rr-callout-danger')).toBeVisible();
    });

    test('Help explains the scoring lock and keyboard access to information icons', async ({ page }) => {
        await openApp(page, 'help');
        const text = await help(page).textContent();
        expect(text).toContain("Once a result has been recorded, Time or Points and Together or Separate can't be changed.");
        expect(text).toContain("Scoring settings (Time or Points, Together or Separate) can't be changed after results have been recorded.");
        expect(text).toContain('Scoring settings are locked once results have been recorded.');
        expect(text).not.toContain("It's best to choose the scoring type before you start recording");
        expect(text).toContain('press Tab to reach them with a keyboard');
    });
});

test.describe('Help Quick Start on a touch phone', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test('tapping a card opens its step without leaving Help', async ({ page }) => {
        await openApp(page, 'help');
        await help(page).locator('.rr-quick-card').nth(2).tap();
        await expect(toggle(page, 'guide')).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('#help-step-record')).toBeFocused();
        await expect(page.locator('#help-step-record')).toBeInViewport();
        expect(await page.evaluate(() => window.router.currentPage)).toBe('help');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    });
});
