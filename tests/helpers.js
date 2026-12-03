// Shared helpers for the Playwright suite.
// Each test gets a fresh browser context, so IndexedDB starts empty every time.
const { expect } = require('@playwright/test');

/**
 * Open the app (served at /app/) on a page (hash route) and wait until the router has shown it.
 * @param {import('@playwright/test').Page} page
 * @param {string} route - home | ropers | events | record | results | help
 */
async function openApp(page, route = 'home') {
    await page.goto(`/app/#${route}`);
    // #page-home is marked active in the static HTML, so wait for the router itself:
    // it only initialises once IndexedDB is open and every page script has loaded.
    await page.waitForFunction((r) => window.router && window.router.currentPage === r, route);
}

/**
 * Navigate using the sidebar link, like a user would.
 */
async function navTo(page, route) {
    await page.locator(`#sidebar .nav-link[data-page="${route}"]`).click();
    await expect(page.locator(`#page-${route}`)).toHaveClass(/active/);
}

/**
 * Insert ropers straight into IndexedDB (much faster than filling the form).
 * Returns the new ids in the same order.
 * @param {import('@playwright/test').Page} page
 * @param {{name: string, position: 'header'|'heeler', skillLevel?: number}[]} ropers
 */
async function seedRopers(page, ropers) {
    return page.evaluate(async (list) => {
        const ids = [];
        for (const r of list) {
            ids.push(await window.dbHelpers.addRoper({ skillLevel: 5, ...r }));
        }
        return ids;
    }, ropers);
}

/**
 * Seed ropers and create a round-robin event directly via the app's own helpers,
 * using the same pairing algorithm the UI uses.
 * @returns {Promise<number>} event id
 */
async function seedEvent(page, { name = 'Test Event', date, headers, heelers, ...rest }) {
    const headerIds = await seedRopers(page, headers.map((n) => ({ name: n, position: 'header' })));
    const heelerIds = await seedRopers(page, heelers.map((n) => ({ name: n, position: 'heeler' })));
    return page.evaluate(
        async ({ name, date, headerIds, heelerIds, rest }) => {
            const pairings = window.app.generateRoundRobinPairings(
                headerIds.map((id) => ({ id })),
                heelerIds.map((id) => ({ id }))
            );
            return window.dbHelpers.createEvent({
                name,
                date: date || window.app.getTodayDate(),
                roperIds: [...headerIds, ...heelerIds],
                pairings,
                ...rest,
            });
        },
        { name, date, headerIds, heelerIds, rest }
    );
}

/** The app's custom confirm dialog. */
function confirmModal(page) {
    const modal = page.locator('#confirm-modal');
    return {
        modal,
        confirm: () => modal.locator('#confirm-modal-confirm').click(),
        cancel: () => modal.locator('#confirm-modal-cancel').click(),
    };
}

/** Toast notifications are appended to <body> as fixed divs. */
function toast(page, text) {
    return page.locator('body > div.fixed.top-20', { hasText: text });
}

/** Run cards on the Record page, in draw order. */
function runCards(page) {
    return page.locator('#record-teams-list > li[data-run-id]');
}

/**
 * Open a run's entry on Record Runs if it is collapsed (only the active run is open),
 * the way a coordinator would by tapping "Enter time"/"Enter score".
 */
async function openRun(page, index) {
    const card = runCards(page).nth(index);
    if ((await card.getAttribute('data-expanded')) === 'false') {
        // Tap the card itself (always visible; does nothing if it opened in the meantime,
        // e.g. when auto-advance reaches it while a previous save finishes)
        await card.click({ position: { x: 6, y: 6 } });
    }
    await expect(card).toHaveAttribute('data-expanded', 'true');
    return card;
}

/**
 * Pick an event in one of the event dropdowns by (partial) name.
 * Option labels are "<name> - <date>", so match on the name prefix.
 */
async function selectEvent(page, selectId, eventName) {
    const option = page.locator(`#${selectId} option`, { hasText: eventName }).first();
    await expect(option).toBeAttached();
    const value = await option.getAttribute('value');
    await page.locator(`#${selectId}`).selectOption(value);
}

module.exports = { openApp, navTo, seedRopers, seedEvent, confirmModal, toast, runCards, selectEvent, openRun };
