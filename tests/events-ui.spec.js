// Manage Events redesign: tabs, form sections, roper lists, teams table, editing, dialogs,
// responsive layout and accessibility. Core create/generate behaviour is in events.spec.js.
const { test, expect } = require('./fixtures');
const AxeBuilder = require('@axe-core/playwright').default;
const { openApp, toast, runCards } = require('./helpers');

const HEADERS = ['Header A', 'Header B', 'Header C'];
const HEELERS = ['Heeler X', 'Heeler Y'];

/** Seed ropers (and optionally events) through the app's own helpers, then open Manage Events. */
async function openEvents(page, { headers = HEADERS, heelers = HEELERS, events = [] } = {}) {
    await openApp(page);
    await page.evaluate(async ({ headers, heelers, events }) => {
        const ids = {};
        for (const name of headers) ids[name] = await window.dbHelpers.addRoper({ name, position: 'header', skillLevel: 5 });
        for (const name of heelers) ids[name] = await window.dbHelpers.addRoper({ name, position: 'heeler', skillLevel: 5 });
        for (const ev of events) {
            const h = ev.headers.map((n) => ({ id: ids[n] }));
            const e = ev.heelers.map((n) => ({ id: ids[n] }));
            const id = await window.dbHelpers.createEvent({
                name: ev.name, date: ev.date || window.app.getTodayDate(),
                roperIds: [...h, ...e].map((r) => r.id),
                pairings: window.app.generateRoundRobinPairings(h, e),
                penalties: [{ name: 'One Leg', seconds: 5 }, { name: 'Barrier', seconds: 5 }],
            });
            const runs = (await window.dbHelpers.getRunsByEvent(id)).sort((a, b) => a.id - b.id);
            for (const run of runs.slice(0, ev.recorded || 0)) {
                await window.dbHelpers.recordRunTime(run.id, { rawTime: 8.5, finalTime: 8.5, penalties: [] });
            }
            if (ev.completed) await window.dbHelpers.updateEvent(id, { status: 'completed' });
        }
    }, { headers, heelers, events });
    await page.evaluate(() => window.router.navigate('events'));
    await page.waitForFunction(() => window.router.currentPage === 'events');
    await page.waitForTimeout(350); // page fade-in
}

const tab = (page, name) => page.getByRole('tab', { name });
const createRow = (page, name) => page.locator('#event-headers-selection label, #event-heelers-selection label').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });
const modifyRow = (page, name) => page.locator('#modify-headers-selection label, #modify-heelers-selection label').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });

async function pickEvent(page, name) {
    await tab(page, 'Manage Existing Events').click();
    const value = await page.locator('#modify-event-select option', { hasText: name }).getAttribute('value');
    await page.locator('#modify-event-select').selectOption(value);
    await expect(page.locator('#modify-event-section')).toBeVisible();
}

test.describe('Tabs', () => {
    test('a tab chosen while the page is still loading stays chosen (no switch back to Create)', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await page.evaluate(() => window.router.navigate('home'));
        await page.waitForFunction(() => window.router.currentPage === 'home');
        // Hold the event list until the test lets it finish, so the click lands mid-load every time
        await page.evaluate(() => {
            const original = window.dbHelpers.getAllEvents.bind(window.dbHelpers);
            let release;
            window.__eventsGate = new Promise((r) => { release = r; });
            window.__releaseEvents = release;
            window.dbHelpers.getAllEvents = async () => { await window.__eventsGate; return original(); };
        });
        await page.evaluate(() => window.router.navigate('events'));
        await page.waitForFunction(() => window.router.currentPage === 'events');
        await tab(page, 'Manage Existing Events').click();
        await expect(tab(page, 'Manage Existing Events')).toHaveAttribute('aria-selected', 'true');
        await page.evaluate(() => window.__releaseEvents());
        await expect(page.locator('#modify-event-select option', { hasText: 'Weekly' })).toBeAttached();
        // Loading has finished (the list is filled) and the chosen tab is still showing
        await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
        await expect(tab(page, 'Manage Existing Events')).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator('#events-panel-manage')).toBeVisible();
        await expect(page.locator('#modify-event-select')).toBeVisible();
        // A fresh visit still starts on Create New Event
        await page.evaluate(() => window.router.navigate('home'));
        await page.waitForFunction(() => window.router.currentPage === 'home');
        await page.evaluate(() => window.router.navigate('events'));
        await expect(tab(page, 'Create New Event')).toHaveAttribute('aria-selected', 'true');
    });

    test('no duplicate page heading; opens on Create New Event when there are no events', async ({ page }) => {
        await openEvents(page);
        await expect(page.locator('#page-events').getByRole('heading', { name: 'Manage Events' })).toHaveCount(0);
        await expect(tab(page, 'Create New Event')).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator('#events-panel-create')).toBeVisible();
        await expect(page.locator('#events-panel-manage')).toBeHidden();
    });

    test('still opens on Create New Event when events exist; Manage tab shows a count', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await expect(tab(page, 'Create New Event')).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator('#events-panel-create')).toBeVisible();
        await expect(page.locator('#events-tab-count')).toHaveText('1');
    });

    test('unsaved create-form values survive switching tabs', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await tab(page, 'Create New Event').click();
        await page.locator('#event-name').fill('Half Finished');
        await page.locator('#create-event-form').getByText('Points', { exact: true }).click();
        await createRow(page, 'Header B').click();

        await tab(page, 'Manage Existing Events').click();
        await pickEvent(page, 'Weekly');
        await page.locator('#modify-event-name-input').fill('Weekly (edited)');

        await tab(page, 'Create New Event').click();
        await expect(page.locator('#event-name')).toHaveValue('Half Finished');
        await expect(page.locator('input[name="event-scoring-type"][value="points"]')).toBeChecked();
        await expect(createRow(page, 'Header B').locator('input')).toBeChecked();

        await tab(page, 'Manage Existing Events').click();
        await expect(page.locator('#modify-event-name-input')).toHaveValue('Weekly (edited)');
    });

    test('arrow keys, Home and End move between tabs', async ({ page }) => {
        await openEvents(page);
        await tab(page, 'Create New Event').focus();
        await page.keyboard.press('ArrowRight');
        await expect(tab(page, 'Manage Existing Events')).toBeFocused();
        await expect(tab(page, 'Manage Existing Events')).toHaveAttribute('aria-selected', 'true');
        await page.keyboard.press('Home');
        await expect(tab(page, 'Create New Event')).toHaveAttribute('aria-selected', 'true');
        await page.keyboard.press('End');
        await expect(page.locator('#events-panel-manage')).toBeVisible();
    });

    test('empty Manage tab offers a way to create an event', async ({ page }) => {
        await openEvents(page);
        await tab(page, 'Manage Existing Events').click();
        await expect(page.locator('#modify-events-empty')).toContainText('No events yet');
        await page.locator('#modify-events-empty').getByRole('button', { name: 'Create New Event' }).click();
        await expect(tab(page, 'Create New Event')).toHaveAttribute('aria-selected', 'true');
    });
});

test.describe('Create New Event form', () => {
    test('is organised into sections', async ({ page }) => {
        await openEvents(page);
        const form = page.locator('#create-event-form');
        for (const name of ['Scoring Settings', 'Event Details', 'Penalties', 'Select Participating Ropers']) {
            await expect(form.getByRole('heading', { name })).toBeVisible();
        }
    });

    for (const [tracking, label] of [['together', 'Together'], ['separate', 'Separate']]) {
        test(`creates a points event tracked ${tracking}`, async ({ page }) => {
            await openEvents(page);
            const form = page.locator('#create-event-form');
            await form.getByText('Points', { exact: true }).click();
            await expect(page.locator('#points-tracking-section')).toBeVisible();
            await expect(page.locator('#event-penalties-section')).toBeHidden();
            await form.getByText(label, { exact: true }).click();
            await page.locator('#event-name').fill(`Points ${label}`);
            await page.locator('#select-all-headers').check();
            await page.locator('#select-all-heelers').check();
            await page.getByRole('button', { name: 'Generate Event' }).click();
            await expect(toast(page, `Event "Points ${label}" created with 6 teams!`)).toBeVisible();
            const saved = await page.evaluate(async () => (await window.db.events.toArray())[0]);
            expect(saved.scoringType).toBe('points');
            expect(saved.pointsTracking).toBe(tracking);
        });
    }

    test('time events keep penalties, including added ones', async ({ page }) => {
        await openEvents(page);
        await page.getByRole('button', { name: 'Add Penalty' }).first().click();
        const rows = page.locator('#penalties-list .penalty-item');
        await expect(rows).toHaveCount(3);
        await expect(rows.nth(2).locator('.penalty-name')).toBeFocused();
        await page.keyboard.type('Crossfire');
        await page.locator('#event-name').fill('Timed');
        await page.locator('#select-all-headers').check();
        await page.locator('#select-all-heelers').check();
        await page.getByRole('button', { name: 'Generate Event' }).click();
        await expect(toast(page, 'created with 6 teams')).toBeVisible();
        const saved = await page.evaluate(async () => (await window.db.events.toArray())[0]);
        expect(saved.scoringType).toBe('time');
        expect(saved.penalties.map((p) => p.name)).toEqual(['One Leg', 'Barrier', 'Crossfire']);
    });
});

test.describe('After Generate Event', () => {
    test('all roper selections are cleared, even ones made before a search or Quick Add', async ({ page }) => {
        await openEvents(page);
        await createRow(page, 'Header A').click();
        await page.locator('#event-headers-search').fill('Header');   // redraws the list with Header A checked
        await page.locator('#event-headers-search').fill('');
        await page.locator('#select-all-headers').check();
        await page.locator('#select-all-heelers').check();
        await page.locator('#event-name').fill('First');
        await page.getByRole('button', { name: 'Generate Event' }).click();
        await expect(toast(page, 'created with 6 teams')).toBeVisible();

        await expect(page.locator('#header-count')).toHaveText('0 selected');
        await expect(page.locator('#heeler-count')).toHaveText('0 selected');
        await expect(page.locator('input[name="event-roper"]:checked')).toHaveCount(0);

        // ...and they stay cleared when you come back to the page
        await page.evaluate(() => window.router.navigate('home'));
        await page.evaluate(() => window.router.navigate('events'));
        await page.waitForFunction(() => window.router.currentPage === 'events');
        await expect(page.locator('#header-count')).toHaveText('0 selected');
        await expect(page.locator('input[name="event-roper"]:checked')).toHaveCount(0);
    });

    test("a new event doesn't pick up penalties from the event open in the Manage tab", async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Old', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await pickEvent(page, 'Old');
        await page.locator('#modify-penalties-list .penalty-name').first().fill('Old Only Penalty');
        await tab(page, 'Create New Event').click();
        await page.locator('#event-name').fill('New');
        await page.locator('#select-all-headers').check();
        await page.locator('#select-all-heelers').check();
        await page.getByRole('button', { name: 'Generate Event' }).click();
        await expect(toast(page, 'Event "New" created')).toBeVisible();
        const penalties = await page.evaluate(async () => (await window.db.events.toArray()).find((e) => e.name === 'New').penalties);
        expect(penalties).toEqual([{ name: 'One Leg', seconds: 5 }, { name: 'Barrier', seconds: 5 }]);
    });
});

test.describe('Participant selection', () => {
    test('tapping anywhere on a row selects it; counts and Select All work', async ({ page }) => {
        await openEvents(page);
        await createRow(page, 'Header B').locator('span').click(); // the name, not the checkbox
        await expect(createRow(page, 'Header B').locator('input')).toBeChecked();
        await expect(page.locator('#header-count')).toHaveText('1 selected');
        await page.locator('#select-all-heelers').check();
        await expect(page.locator('#heeler-count')).toHaveText('2 selected');
    });

    test('header and heeler lists use different position colors and brand checkboxes', async ({ page }) => {
        await openEvents(page);
        await createRow(page, 'Header A').click();
        await createRow(page, 'Heeler X').click();
        const bg = (l) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(await bg(createRow(page, 'Header A'))).not.toBe(await bg(createRow(page, 'Heeler X')));
        expect(await bg(page.locator('#header-count'))).not.toBe(await bg(page.locator('#heeler-count')));
        const accent = await createRow(page, 'Header A').locator('input').evaluate((el) => getComputedStyle(el).accentColor);
        expect(accent).toBe('rgb(53, 103, 115)'); // muted teal, not purple
    });

    test('each list scrolls on its own when long', async ({ page }) => {
        const many = Array.from({ length: 20 }, (_, i) => `Header ${String(i + 1).padStart(2, '0')}`);
        await openEvents(page, { headers: many });
        const list = page.locator('#event-headers-selection');
        const box = await list.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight, overflow: getComputedStyle(el).overflowY }));
        expect(box.overflow).toBe('auto');
        expect(box.scroll).toBeGreaterThan(box.client);
    });

    test('Quick Add Roper: focus, Escape, and the new roper is selected', async ({ page }) => {
        await openEvents(page);
        const addHeader = page.locator('#events-panel-create').getByRole('button', { name: 'Add Header' });
        await addHeader.click();
        const dialog = page.getByRole('dialog', { name: 'Quick Add Roper' });
        await expect(dialog).toBeVisible();
        await expect(page.locator('#modal-roper-name')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(addHeader).toBeFocused();

        await addHeader.click();
        await page.locator('#modal-roper-name').fill('Late Entry');
        await dialog.getByRole('button', { name: 'Add Roper', exact: true }).click();
        await expect(dialog).toBeHidden();
        await expect(createRow(page, 'Late Entry').locator('input')).toBeChecked();
        await expect(page.locator('#header-count')).toHaveText('1 selected');
    });

    test('Quick Add Roper while editing selects the roper in the edit lists', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await pickEvent(page, 'Weekly');
        await page.locator('#events-panel-manage').getByRole('button', { name: 'Add Heeler' }).click();
        await page.locator('#modal-roper-name').fill('Walk Up');
        await page.getByRole('dialog', { name: 'Quick Add Roper' }).getByRole('button', { name: 'Add Roper', exact: true }).click();
        await expect(modifyRow(page, 'Walk Up').locator('input')).toBeChecked();
        await expect(page.locator('#modify-heeler-count')).toHaveText('2 selected');
    });
});

test.describe('Generated Teams', () => {
    test('compact table with a team count, and Begin Event is on screen even for long lists', async ({ page }) => {
        const headers = Array.from({ length: 6 }, (_, i) => `H${i + 1}`);
        const heelers = Array.from({ length: 6 }, (_, i) => `L${i + 1}`);
        await openEvents(page, { headers, heelers });
        await page.locator('#event-name').fill('Big One');
        await page.locator('#select-all-headers').check();
        await page.locator('#select-all-heelers').check();
        await page.getByRole('button', { name: 'Generate Event' }).click();

        const section = page.locator('#pairings-section');
        await expect(section.locator('th')).toHaveText(['Run', 'Header', 'Heeler', 'Round']);
        await expect(page.locator('#pairings-list > tr')).toHaveCount(36);
        await expect(page.locator('#pairings-count')).toHaveText('36 teams');
        await expect(page.locator('#begin-event-btn')).toBeInViewport();

        await page.locator('#begin-event-btn').click();
        await expect(page.locator('#page-record')).toHaveClass(/active/);
        await expect(page.locator('#record-event-select option:checked')).toContainText('Big One');
        await expect(runCards(page)).toHaveCount(36);
    });
});

test.describe('Manage Existing Events', () => {
    test('active event: badge, teal Update, outlined Cancel, Begin Event', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await pickEvent(page, 'Weekly');
        await expect(page.locator('#modify-event-status-badge')).toHaveText('Active');
        await expect(page.getByRole('button', { name: 'Update Event' })).toHaveClass(/rr-btn-primary/);
        await expect(page.locator('#event-edit-buttons').getByRole('button', { name: 'Cancel' })).toHaveClass(/rr-btn-outline/);
        await expect(page.locator('#event-edit-warning')).toContainText('Changing ropers will regenerate all teams');
        await page.locator('#begin-existing-event-btn').click();
        await expect(page.locator('#page-record')).toHaveClass(/active/);
        await expect(page.locator('#record-event-select option:checked')).toContainText('Weekly');
    });

    test('renaming keeps recorded runs and asks no question', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A', 'Header B'], heelers: ['Heeler X'], recorded: 1 }] });
        await pickEvent(page, 'Weekly');
        await page.locator('#modify-event-name-input').fill('Weekly Renamed');
        await page.getByRole('button', { name: 'Update Event' }).click();
        await expect(toast(page, 'Event updated successfully!')).toBeVisible();
        await expect(page.locator('#confirm-modal')).toBeHidden();
        expect(await page.evaluate(() => window.db.runs.filter((r) => r.completed).count())).toBe(1);
    });

    test('erasing recorded runs needs explicit confirmation, and Keep Editing loses nothing', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A', 'Header B'], heelers: ['Heeler X', 'Heeler Y'], recorded: 3 }] });
        await pickEvent(page, 'Weekly');
        await page.locator('#modify-event-name-input').fill('Weekly v2');
        await modifyRow(page, 'Header C').click();
        await page.getByRole('button', { name: 'Update Event' }).click();

        const dialog = page.getByRole('alertdialog', { name: 'Erase recorded runs?' });
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText('This event has 3 recorded runs');
        await expect(dialog).toContainText('permanently erase them');
        await expect(dialog.getByRole('button', { name: 'Keep Editing' })).toBeFocused(); // safe choice first
        await expect(dialog.getByRole('button', { name: 'Update and Erase Runs' })).toHaveClass(/rr-btn-danger/);

        await dialog.getByRole('button', { name: 'Keep Editing' }).click();
        await expect(dialog).toBeHidden();
        expect(await page.evaluate(() => window.db.runs.filter((r) => r.completed).count())).toBe(3);
        await expect(page.locator('#modify-event-name-input')).toHaveValue('Weekly v2');
        await expect(modifyRow(page, 'Header C').locator('input')).toBeChecked();

        await page.getByRole('button', { name: 'Update Event' }).click();
        await dialog.getByRole('button', { name: 'Update and Erase Runs' }).click();
        await expect(toast(page, 'Event updated with 6 new teams!')).toBeVisible();
        expect(await page.evaluate(() => window.db.runs.filter((r) => r.completed).count())).toBe(0);
        expect(await page.evaluate(() => window.db.runs.count())).toBe(6);
    });

    test('changing penalties on an event with recorded runs also asks first; Escape keeps editing', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'], recorded: 1 }] });
        await pickEvent(page, 'Weekly');
        await page.locator('#modify-penalties-list .penalty-seconds').first().fill('10');
        await page.getByRole('button', { name: 'Update Event' }).click();
        const dialog = page.getByRole('alertdialog', { name: 'Erase recorded runs?' });
        await expect(dialog).toContainText('1 recorded run');
        await expect(dialog).toContainText('changes to penalties');
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        expect(await page.evaluate(() => window.db.runs.filter((r) => r.completed).count())).toBe(1);
        await expect(page.locator('#modify-penalties-list .penalty-seconds').first()).toHaveValue('10');
    });

    test('changing ropers with nothing recorded uses the regular confirmation', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await pickEvent(page, 'Weekly');
        await modifyRow(page, 'Header B').click();
        await page.getByRole('button', { name: 'Update Event' }).click();
        const dialog = page.getByRole('alertdialog', { name: 'Update Event' });
        await expect(dialog).toContainText('Changing ropers will regenerate all teams');
        await dialog.getByRole('button', { name: 'Update Event' }).click();
        await expect(toast(page, 'Event updated with 2 new teams!')).toBeVisible();
    });

    test('View Participants is only shown while an event is selected', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        const view = page.locator('#view-participants-btn');
        await tab(page, 'Manage Existing Events').click();
        await expect(view).toBeHidden();
        await pickEvent(page, 'Weekly');
        await expect(view).toBeVisible();
        await page.locator('#event-edit-buttons').getByRole('button', { name: 'Cancel' }).click();
        await expect(view).toBeHidden();

        await pickEvent(page, 'Weekly');
        await page.locator('#modify-event-name-input').fill('Weekly Renamed');
        await page.getByRole('button', { name: 'Update Event' }).click();   // name-only update resets the picker
        await expect(toast(page, 'Event updated successfully!')).toBeVisible();
        await expect(view).toBeHidden();

        await pickEvent(page, 'Weekly Renamed');
        await page.locator('#modify-event-select').selectOption('');
        await expect(view).toBeHidden();
    });

    test('saving new teams keeps the event open and shows the generated teams', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await pickEvent(page, 'Weekly');
        await modifyRow(page, 'Header B').click();
        await modifyRow(page, 'Heeler Y').click();
        await page.getByRole('button', { name: 'Update Event' }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Update Event' }).click();
        await expect(toast(page, 'Event updated with 4 new teams!')).toBeVisible();

        // Still editing the same event, with the saved ropers ticked
        await expect(page.locator('#modify-event-select option:checked')).toContainText('Weekly');
        await expect(page.locator('#modify-event-section')).toBeVisible();
        await expect(page.locator('#modify-header-count')).toHaveText('2 selected');
        await expect(page.locator('#view-participants-btn')).toBeVisible();

        // Same teams table as Create New Event, in the saved order
        const card = page.locator('#modify-pairings-section');
        await expect(card).toBeVisible();
        await expect(page.locator('#modify-pairings-count')).toHaveText('4 teams');
        const rows = await page.locator('#modify-pairings-list > tr').evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((td) => td.textContent.trim())));
        const saved = await page.evaluate(async () => {
            const ev = (await window.db.events.toArray())[0];
            const names = Object.fromEntries((await window.db.ropers.toArray()).map((r) => [r.id, r.name]));
            return ev.pairings.map((p, i) => [String(i + 1), names[p.headerId], names[p.heelerId], String(p.round)]);
        });
        expect(rows).toEqual(saved);

        // Choosing another event (or none) hides the card
        await page.locator('#modify-event-select').selectOption('');
        await expect(card).toBeHidden();
    });

    test('Begin Event on the updated teams opens Record Runs for that event', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await pickEvent(page, 'Weekly');
        await modifyRow(page, 'Header B').click();
        await page.getByRole('button', { name: 'Update Event' }).click();
        await page.getByRole('alertdialog').getByRole('button', { name: 'Update Event' }).click();
        await page.locator('#begin-updated-event-btn').click();
        await expect(page.locator('#page-record')).toHaveClass(/active/);
        await expect(page.locator('#record-event-select option:checked')).toContainText('Weekly');
        await expect(runCards(page)).toHaveCount(2);
    });

    test('completed events: simple green view with a single Reactivate button', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Done', headers: ['Header A'], heelers: ['Heeler X'], completed: true }] });
        await pickEvent(page, 'Done');
        await expect(page.locator('#modify-event-status-badge')).toHaveText('Completed');
        await expect(page.locator('#event-completed-view')).toBeVisible();
        await expect(page.locator('#event-editing-view')).toBeHidden();
        await expect(page.locator('#modify-event-section').getByRole('button', { name: /Reactivate|Mark as/ })).toHaveCount(1);

        await page.getByRole('button', { name: 'Reactivate Event' }).click();
        await page.getByRole('alertdialog', { name: 'Reactivate Event?' }).getByRole('button', { name: 'Reactivate Event' }).click();
        await expect(toast(page, 'Event reactivated!')).toBeVisible();
        await expect(page.locator('#modify-event-status-badge')).toHaveText('Active');
        await expect(page.locator('#event-editing-view')).toBeVisible();
    });
});

test.describe('View Participants', () => {
    test('lists participants, keeps actions visible, copies the same text as before', async ({ page }) => {
        const headers = Array.from({ length: 25 }, (_, i) => `Header ${String(i + 1).padStart(2, '0')}`);
        await page.setViewportSize({ width: 320, height: 640 });
        await openEvents(page, { headers, events: [{ name: 'Crowd', date: '2026-06-15', headers, heelers: ['Heeler X'] }] });
        await pickEvent(page, 'Crowd');
        await page.evaluate(() => {
            window.__copied = null;
            navigator.clipboard.writeText = async (text) => { window.__copied = text; };
        });

        const viewButton = page.getByRole('button', { name: 'View Participants' });
        await viewButton.click();
        const dialog = page.getByRole('dialog', { name: 'Participants' });
        await expect(dialog).toContainText('Crowd - Jun 15, 2026');
        await expect(page.locator('#participants-total')).toHaveText('26');
        const copy = dialog.getByRole('button', { name: 'Copy List' });
        await expect(copy).toBeFocused();
        await expect(copy).toBeInViewport();                                   // long list scrolls, actions stay put
        await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeInViewport();

        await copy.click();
        await expect(toast(page, 'Participant list copied to clipboard!')).toBeVisible();
        const expected = 'Crowd - Jun 15, 2026\nTotal Participants: 26\n\n' +
            `Headers (25):\n${headers.map((h) => `- ${h}`).join('\n')}\n\n` +
            'Heelers (1):\n- Heeler X\n';
        expect(await page.evaluate(() => window.__copied)).toBe(expected);

        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(viewButton).toBeFocused();
    });

    test('Tab stays inside an open dialog', async ({ page }) => {
        await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
        await pickEvent(page, 'Weekly');
        await page.getByRole('button', { name: 'View Participants' }).click();
        const dialog = page.getByRole('dialog', { name: 'Participants' });
        for (let i = 0; i < 5; i++) {
            await page.keyboard.press('Tab');
            expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
        }
    });
});

for (const [label, viewport] of [['small phone', { width: 320, height: 640 }], ['phone', { width: 375, height: 812 }], ['tablet', { width: 768, height: 1024 }], ['desktop', { width: 1280, height: 900 }]]) {
    test.describe(`Manage Events on ${label}`, () => {
        test.use({ viewport });

        test('no sideways scrolling on either tab; lists side by side only on wide screens', async ({ page }) => {
            await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A'], heelers: ['Heeler X'] }] });
            const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
            await pickEvent(page, 'Weekly');
            await noOverflow();
            await tab(page, 'Create New Event').click();
            await noOverflow();

            const headers = await page.locator('#event-headers-selection').boundingBox();
            const heelers = await page.locator('#event-heelers-selection').boundingBox();
            const addHeader = await page.locator('#events-panel-create').getByRole('button', { name: 'Add Header' }).boundingBox();
            const addHeeler = await page.locator('#events-panel-create').getByRole('button', { name: 'Add Heeler' }).boundingBox();
            if (viewport.width >= 768) {
                expect(Math.abs(headers.y - heelers.y)).toBeLessThan(2);           // side by side
                expect(Math.abs(headers.height - heelers.height)).toBeLessThan(2); // equal heights
                expect(Math.abs(addHeader.y - addHeeler.y)).toBeLessThan(2);       // buttons aligned
                expect(headers.height).toBeLessThan(300);                          // not forced tall with few ropers
            } else {
                expect(heelers.y).toBeGreaterThan(headers.y + headers.height);     // stacked
            }
        });

        test('meets WCAG AA on both tabs and in every dialog', async ({ page }) => {
            await openEvents(page, { events: [{ name: 'Weekly', headers: ['Header A', 'Header B'], heelers: ['Heeler X'], recorded: 1 }] });
            const check = async (selector) => {
                await page.waitForTimeout(250);
                const results = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa']).analyze();
                const fails = results.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}: ${n.failureSummary}`));
                expect(fails, fails.join('\n')).toEqual([]);
            };
            await pickEvent(page, 'Weekly');
            await check('#page-events');

            await page.getByRole('button', { name: 'View Participants' }).click();
            await check('#participants-modal');
            await page.keyboard.press('Escape');

            await page.locator('#events-panel-manage').getByRole('button', { name: 'Add Header' }).click();
            await check('#add-roper-modal');
            await page.keyboard.press('Escape');

            await modifyRow(page, 'Header C').click();
            await page.getByRole('button', { name: 'Update Event' }).click();
            await check('#confirm-modal');
            await page.keyboard.press('Escape');

            await tab(page, 'Create New Event').click();
            await page.locator('#event-name').fill('Teams');
            await page.locator('#select-all-headers').check();
            await page.locator('#select-all-heelers').check();
            await page.getByRole('button', { name: 'Generate Event' }).click();
            await expect(page.locator('#pairings-section')).toBeVisible();
            await check('#page-events');
        });
    });
}
