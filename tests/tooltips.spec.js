// Information icons (.tooltip): reachable and readable by keyboard, dismissible with Escape,
// with mouse hover and touch working as before.
const { test, expect } = require('./fixtures');
const { openApp } = require('./helpers');

const floating = (page) => page.locator('#rr-tooltip');
const icon = (page, scope, topic) => page.locator(`${scope} .tooltip[aria-label="More information: ${topic}"]`);

async function openEvents(page) {
    await openApp(page, 'events');
    await page.waitForTimeout(350); // page fade-in
}

test.describe('Information icons', () => {
    test('every icon is focusable with a name, a description and no change to field labels', async ({ page }) => {
        await openApp(page);
        const icons = await page.locator('.tooltip').evaluateAll((els) => els.map((el) => ({
            tabindex: el.getAttribute('tabindex'),
            role: el.getAttribute('role'),
            label: el.getAttribute('aria-label'),
            described: document.getElementById(el.getAttribute('aria-describedby'))?.textContent.trim(),
            text: el.querySelector('.tooltip-text').textContent.trim(),
            inLabel: !!el.closest('label'),
        })));
        expect(icons.length).toBeGreaterThanOrEqual(10);
        for (const i of icons) {
            expect(i.tabindex).toBe('0');
            expect(i.role).toBe('button');
            expect(i.label).toMatch(/^More information: \S/);
            expect(i.described).toBe(i.text);
            expect(i.inLabel).toBe(false); // icons inside a <label> would change the field's name
        }
        // Topics come from the heading or label next to the icon
        const labels = icons.map((i) => i.label);
        for (const topic of ['Add New Roper', 'Event Details', 'Places to Pay', 'Penalties', 'Scoring Settings', 'Select an Event', 'Event']) {
            expect(labels).toContain(`More information: ${topic}`);
        }
        // Field names are unchanged
        await page.evaluate(() => window.router.navigate('events'));
        await expect(page.getByLabel('Places to Pay', { exact: true }).first()).toHaveAttribute('id', 'event-places-to-pay');
        await page.evaluate(() => window.router.navigate('record'));
        await expect(page.locator('label[for="record-event-select"]')).toHaveText('Event');
        expect(await page.locator('#record-event-select').evaluate((el) => el.labels[0].textContent.trim())).toBe('Event');
    });

    test('keyboard: Tab shows the text with a focus ring, Escape hides it, Enter shows it again, Tab away hides it', async ({ page }) => {
        await openEvents(page);
        const details = icon(page, '#page-events', 'Event Details');
        const before = await details.boundingBox();
        await page.locator('#event-name').focus();
        await page.keyboard.press('Shift+Tab');
        // Tab order: walk back to the icon if anything sits between it and the field
        for (let i = 0; i < 5 && !(await details.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Shift+Tab');
        await expect(details).toBeFocused();
        await expect(floating(page)).toHaveClass(/visible/);
        await expect(floating(page)).toHaveText(/Create a new roping event/);
        await expect(floating(page)).toHaveAttribute('role', 'tooltip');
        await expect(details).toHaveAttribute('aria-expanded', 'true');
        const outline = await details.evaluate((el) => getComputedStyle(el).outlineStyle + ' ' + getComputedStyle(el).outlineWidth);
        expect(outline).toBe('solid 2px');
        expect(await details.boundingBox()).toEqual(before); // no layout shift

        await page.keyboard.press('Escape');
        await expect(floating(page)).not.toHaveClass(/visible/);
        await expect(details).toBeFocused();
        await expect(details).toHaveAttribute('aria-expanded', 'false');

        await page.keyboard.press('Enter');
        await expect(floating(page)).toHaveClass(/visible/);
        await page.keyboard.press(' ');
        await expect(floating(page)).not.toHaveClass(/visible/);
        await page.keyboard.press('Enter');
        await expect(floating(page)).toHaveClass(/visible/);

        await page.keyboard.press('Tab');
        await expect(details).not.toBeFocused();
        await expect(floating(page)).not.toHaveClass(/visible/);
    });

    test('keyboard: moving between icons shows each one in turn', async ({ page }) => {
        await openEvents(page);
        const details = icon(page, '#page-events', 'Event Details');
        const places = icon(page, '#events-panel-create', 'Places to Pay');
        await details.focus();
        await expect(floating(page)).toHaveText(/Create a new roping event/);
        await places.focus();
        await expect(floating(page)).toHaveText(/Number of top places/);
        await expect(details).toHaveAttribute('aria-expanded', 'false');
        await expect(places).toHaveAttribute('aria-expanded', 'true');
    });

    test('the tooltip stays with a focused icon when the page scrolls', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 500 });
        await openEvents(page);
        const penalties = icon(page, '#page-events', 'Penalties');
        await penalties.focus();
        await expect(floating(page)).toHaveClass(/visible/);
        await page.mouse.wheel(0, 120);
        await page.waitForTimeout(150);
        await expect(floating(page)).toHaveClass(/visible/);
        const iconBox = await penalties.boundingBox();
        const top = await floating(page).evaluate((el) => parseFloat(el.style.top));
        expect(Math.abs(top - (iconBox.y + iconBox.height / 2))).toBeLessThan(3);
    });

    test('mouse: hover shows, moving away hides (also after clicking the icon)', async ({ page }) => {
        await openEvents(page);
        const details = icon(page, '#page-events', 'Event Details');
        await details.hover();
        await expect(floating(page)).toHaveClass(/visible/);
        await page.locator('#event-name').hover();
        await expect(floating(page)).not.toHaveClass(/visible/);
        await details.click();
        await expect(details).not.toBeFocused(); // a click doesn't leave it stuck open
        await expect(floating(page)).toHaveClass(/visible/);
        await page.locator('#event-name').hover();
        await expect(floating(page)).not.toHaveClass(/visible/);
    });
});

test.describe('Information icons on a touch phone', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test('tap shows the text, tapping elsewhere hides it, and the tooltip stays on screen', async ({ page }) => {
        await openEvents(page);
        const places = icon(page, '#events-panel-create', 'Places to Pay');
        // Diagnostic: record what hides the tooltip (and which event triggered it)
        await page.evaluate(() => {
            window.__tipLog = [];
            const log = (m) => window.__tipLog.push(`${Math.round(performance.now())} ${m}`);
            const orig = window.hideTooltip;
            window.hideTooltip = function () { log(`HIDE via ${window.event && window.event.type} target=${window.event && window.event.target && (window.event.target.id || window.event.target.className || window.event.target.nodeName)} active=${document.activeElement.id || document.activeElement.className}`); return orig(); };
            ['pointerdown', 'touchstart', 'touchend', 'mouseover', 'mousedown', 'click', 'focusin', 'focusout', 'scroll', 'resize'].forEach((t) =>
                window.addEventListener(t, (e) => log(`${t} ${e.target && (e.target.id || (e.target.className && e.target.className.baseVal !== undefined ? 'svg' : e.target.className) || e.target.nodeName)}`), true));
        });
        await places.tap();
        await expect(floating(page), await page.evaluate(() => window.__tipLog.join('\n'))).toHaveClass(/visible/, { timeout: 2000 }).catch(async (err) => {
            throw new Error(`${err.message}\nLOG:\n${await page.evaluate(() => window.__tipLog.join('\n'))}`);
        });
        const box = await floating(page).boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(375);
        await page.locator('#event-name').tap();
        await expect(floating(page)).not.toHaveClass(/visible/);
        // Also when the tapped field already has focus (no focus change to rely on)
        await places.tap();
        await expect(floating(page)).toHaveClass(/visible/);
        await expect(page.locator('#event-name')).toBeFocused();
        await page.locator('#event-name').tap();
        await expect(floating(page)).not.toHaveClass(/visible/);
        // Tapping a heading or empty space hides it too
        await places.tap();
        await expect(floating(page)).toHaveClass(/visible/);
        await page.locator('#create-details-heading').tap({ position: { x: 4, y: 4 } });
        await expect(floating(page)).not.toHaveClass(/visible/);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    });
});
