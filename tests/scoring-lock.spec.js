// Scoring settings lock: Time/Points and Together/Separate can change freely until recording begins,
// then they're locked in the form AND in the save logic, so recorded results are never reinterpreted.
// Penalty and roper editing keep their existing (destructive, confirmed) behaviour.
const { test, expect } = require('./fixtures');
const AxeBuilder = require('@axe-core/playwright').default;
const { openApp, toast, confirmModal } = require('./helpers');

const LOCK_TEXT = 'Scoring settings cannot be changed after results have been recorded.';

/** Seed 2 headers x 2 heelers and one event; returns { eventId, runIds } (run ids in draw order). */
async function seed(page, { scoringType = 'time', pointsTracking = null } = {}) {
    await openApp(page);
    return page.evaluate(async ({ scoringType, pointsTracking }) => {
        const h = [], e = [];
        for (const name of ['Hank', 'Hal']) h.push({ id: await window.dbHelpers.addRoper({ name, position: 'header', skillLevel: 5 }) });
        for (const name of ['Earl', 'Ed']) e.push({ id: await window.dbHelpers.addRoper({ name, position: 'heeler', skillLevel: 5 }) });
        const eventId = await window.dbHelpers.createEvent({
            name: 'Lock Test', date: window.app.getTodayDate(),
            roperIds: [...h, ...e].map((r) => r.id),
            pairings: window.app.generateRoundRobinPairings(h, e),
            penalties: [{ name: 'One Leg', seconds: 5 }, { name: 'Barrier', seconds: 5 }],
            scoringType, pointsTracking,
        });
        const runIds = (await window.dbHelpers.getRunsByEvent(eventId)).sort((a, b) => a.id - b.id).map((r) => r.id);
        return { eventId, runIds };
    }, { scoringType, pointsTracking });
}

async function openEdit(page) {
    await page.evaluate(() => window.router.navigate('events'));
    await page.waitForFunction(() => window.router.currentPage === 'events');
    await page.getByRole('tab', { name: 'Manage Existing Events' }).click();
    const value = await page.locator('#modify-event-select option', { hasText: 'Lock Test' }).getAttribute('value');
    await page.locator('#modify-event-select').selectOption(value);
    await expect(page.locator('#modify-event-section')).toBeVisible();
}

const typeRadio = (page, v) => page.locator(`input[name="modify-event-scoring-type"][value="${v}"]`);
const trackRadio = (page, v) => page.locator(`input[name="modify-event-points-tracking"][value="${v}"]`);
const note = (page) => page.locator('#modify-scoring-locked-note');
const saved = (page, id) => page.evaluate(async (id) => {
    const ev = await window.dbHelpers.getEvent(id);
    const runs = await window.dbHelpers.getRunsByEvent(id);
    return { scoringType: ev.scoringType, pointsTracking: ev.pointsTracking, name: ev.name, recorded: runs.filter((r) => r.completed).length, runs: runs.length };
}, id);

async function expectLocked(page) {
    await expect(note(page)).toBeVisible();
    await expect(note(page)).toHaveText(LOCK_TEXT);
    for (const v of ['time', 'points']) await expect(typeRadio(page, v)).toBeDisabled();
    for (const v of ['together', 'separate']) await expect(trackRadio(page, v)).toBeDisabled();
    await expect(page.locator('#modify-scoring-type-fieldset')).toHaveAttribute('aria-describedby', 'modify-scoring-locked-note');
}

async function expectUnlocked(page) {
    await expect(note(page)).toBeHidden();
    for (const v of ['time', 'points']) await expect(typeRadio(page, v)).toBeEnabled();
    await expect(page.locator('#modify-scoring-type-fieldset')).not.toHaveAttribute('aria-describedby', /.+/);
}

test.describe('Scoring settings before recording', () => {
    test('can be changed freely and are saved', async ({ page }) => {
        const { eventId } = await seed(page);
        await openEdit(page);
        await expectUnlocked(page);
        await page.locator('#modify-scoring-type-fieldset').getByText('Points').click();
        await page.locator('#modify-points-tracking-fieldset').getByText('Separate').click();
        await page.getByRole('button', { name: 'Update Event' }).click();
        await expect(toast(page, 'Event updated successfully!').last()).toBeVisible();
        expect(await saved(page, eventId)).toMatchObject({ scoringType: 'points', pointsTracking: 'separate' });
        // ...and back again
        await openEdit(page);
        await expectUnlocked(page);
        await page.locator('#modify-scoring-type-fieldset').getByText('Time').click();
        await page.getByRole('button', { name: 'Update Event' }).click();
        // Wait for the save itself (the first save's toast can still be showing)
        await expect.poll(() => saved(page, eventId)).toMatchObject({ scoringType: 'time', pointsTracking: null });
    });

    test('the create form is never locked', async ({ page }) => {
        await seed(page);
        await page.evaluate(() => window.router.navigate('events'));
        await page.waitForFunction(() => window.router.currentPage === 'events');
        await expect(page.locator('input[name="event-scoring-type"][value="points"]')).toBeEnabled();
    });
});

test.describe('Scoring settings once recording has begun', () => {
    const STATES = {
        'a recorded time': async (runId) => window.dbHelpers.recordRunTime(runId, { rawTime: 7.2, finalTime: 7.2, penalties: [] }),
        'a No Time': async (runId) => window.dbHelpers.recordRunTime(runId, { rawTime: null, finalTime: 999999, penalties: [] }),
        'a pending rerun': async (runId) => {
            await window.dbHelpers.recordRunTime(runId, { rawTime: 7.2, finalTime: 7.2, penalties: [] });
            await window.db.runs.update(runId, { time: null, rawTime: null, penalties: [], completed: false, recordedAt: null, isRerun: true });
        },
    };
    for (const [label, record] of Object.entries(STATES)) {
        test(`are locked after ${label} (time event)`, async ({ page }) => {
            const { eventId, runIds } = await seed(page);
            await page.evaluate(`(${record.toString()})(${runIds[0]})`);
            await openEdit(page);
            await expectLocked(page);
            await expect(typeRadio(page, 'time')).toBeChecked();
        });
    }

    const POINT_STATES = {
        'a zero-point score': { points: 0 },
        'a No Score': { points: null, headerPoints: null, heelerPoints: null },
        'a separate score': { headerPoints: 3, heelerPoints: 4 },
    };
    for (const [label, data] of Object.entries(POINT_STATES)) {
        test(`are locked after ${label} (points event)`, async ({ page }) => {
            const tracking = data.headerPoints !== undefined && data.headerPoints !== null ? 'separate' : 'together';
            const { runIds } = await seed(page, { scoringType: 'points', pointsTracking: tracking });
            await page.evaluate(({ id, data }) => window.dbHelpers.recordRunPoints(id, data), { id: runIds[1], data });
            await openEdit(page);
            await expectLocked(page);
            await expect(typeRadio(page, 'points')).toBeChecked();
            await expect(trackRadio(page, tracking)).toBeChecked();
            await expect(page.locator('#modify-points-tracking-section')).toBeVisible();
        });
    }

    test('are locked while an unsaved entry is waiting on Record Runs, and unlock once it is cleared', async ({ page }) => {
        const { eventId, runIds } = await seed(page);
        await page.evaluate((id) => window.app.navigateAndSelect('record', 'record-event-select', id), eventId);
        await page.waitForFunction(() => window.router.currentPage === 'record');
        await page.locator(`#raw-time-${runIds[0]}`).fill('8.4');
        await openEdit(page);
        await expectLocked(page);
        expect((await saved(page, eventId)).recorded).toBe(0); // nothing was saved; the lock comes from the unsaved entry
        // Clear the entry: unlocked again
        await page.evaluate((id) => window.app.navigateAndSelect('record', 'record-event-select', id), eventId);
        await page.waitForFunction(() => window.router.currentPage === 'record');
        await page.locator(`#raw-time-${runIds[0]}`).fill('');
        await openEdit(page);
        await expectUnlocked(page);
    });

    test('other details still save, and the scoring settings and results are kept', async ({ page }) => {
        const { eventId, runIds } = await seed(page, { scoringType: 'points', pointsTracking: 'separate' });
        await page.evaluate((id) => window.dbHelpers.recordRunPoints(id, { headerPoints: 5, heelerPoints: 6 }), runIds[0]);
        await openEdit(page);
        await page.locator('#modify-event-name-input').fill('Lock Test Renamed');
        await page.getByRole('button', { name: 'Update Event' }).click();
        await expect(toast(page, 'Event updated successfully!').last()).toBeVisible();
        expect(await saved(page, eventId)).toEqual({ scoringType: 'points', pointsTracking: 'separate', name: 'Lock Test Renamed', recorded: 1, runs: 4 });
    });

    test('the save logic rejects a change even if the form is bypassed', async ({ page }) => {
        const { eventId, runIds } = await seed(page);
        await page.evaluate((id) => window.dbHelpers.recordRunTime(id, { rawTime: 7.2, finalTime: 7.2, penalties: [] }), runIds[0]);
        await openEdit(page);
        await expectLocked(page);
        // Re-enable the controls by hand and pick Points
        await page.evaluate(() => {
            document.getElementById('modify-scoring-type-fieldset').disabled = false;
            document.querySelector('input[name="modify-event-scoring-type"][value="points"]').checked = true;
        });
        await page.getByRole('button', { name: 'Update Event' }).click();
        await expect(toast(page, LOCK_TEXT)).toBeVisible();
        expect(await saved(page, eventId)).toMatchObject({ scoringType: 'time', recorded: 1, runs: 4 });
        // The form shows the saved setting again, locked
        await expect(typeRadio(page, 'time')).toBeChecked();
        await expectLocked(page);

        // And straight through the database helper
        const result = await page.evaluate(async (id) => {
            try { await window.dbHelpers.updateEvent(id, { scoringType: 'points', pointsTracking: 'together' }); return 'saved'; }
            catch (e) { return e.code; }
        }, eventId);
        expect(result).toBe('SCORING_LOCKED');
        expect(await saved(page, eventId)).toMatchObject({ scoringType: 'time', recorded: 1 });
        // Unchanged settings (and every other field) still save
        expect(await page.evaluate((id) => window.dbHelpers.updateEvent(id, { scoringType: 'time', name: 'Still Fine' }).then(() => 'ok'), eventId)).toBe('ok');
    });

    test('Together/Separate is locked in the save logic too', async ({ page }) => {
        const { eventId, runIds } = await seed(page, { scoringType: 'points', pointsTracking: 'together' });
        await page.evaluate((id) => window.dbHelpers.recordRunPoints(id, { points: 0 }), runIds[0]);
        const result = await page.evaluate(async (id) => {
            try { await window.dbHelpers.updateEvent(id, { scoringType: 'points', pointsTracking: 'separate' }); return 'saved'; }
            catch (e) { return e.code; }
        }, eventId);
        expect(result).toBe('SCORING_LOCKED');
        expect(await saved(page, eventId)).toMatchObject({ pointsTracking: 'together' });
    });
});

test.describe('Penalty and roper editing are unchanged', () => {
    test('changing penalties still erases results after the destructive confirmation', async ({ page }) => {
        const { eventId, runIds } = await seed(page);
        await page.evaluate((id) => window.dbHelpers.recordRunTime(id, { rawTime: 7.2, finalTime: 7.2, penalties: [] }), runIds[0]);
        await openEdit(page);
        await page.locator('#modify-penalties-list input[type="number"]').first().fill('10');
        await page.getByRole('button', { name: 'Update Event' }).click();
        const { modal, confirm } = confirmModal(page);
        await expect(modal.locator('#confirm-modal-title')).toHaveText('Erase recorded runs?');
        await expect(modal.locator('#confirm-modal-confirm')).toHaveText('Update and Erase Runs');
        await confirm();
        await expect(toast(page, 'Event updated with 4 new teams!')).toBeVisible(); // existing behaviour: the draw is regenerated
        expect(await saved(page, eventId)).toMatchObject({ scoringType: 'time', recorded: 0, runs: 4 });
        // With every result cleared, nothing can be reinterpreted, so scoring is free again
        await openEdit(page);
        await expectUnlocked(page);
    });

    test('changing ropers still regenerates the draw; scoring unlocks with the fresh draw', async ({ page }) => {
        const { eventId, runIds } = await seed(page);
        await page.evaluate((id) => window.dbHelpers.recordRunTime(id, { rawTime: 7.2, finalTime: 7.2, penalties: [] }), runIds[0]);
        await openEdit(page);
        await expectLocked(page);
        await page.locator('#modify-heelers-selection label', { hasText: 'Ed' }).click();
        await page.getByRole('button', { name: 'Update Event' }).click();
        await confirmModal(page).confirm();
        await expect(toast(page, 'Event updated with 2 new teams!')).toBeVisible();
        expect(await saved(page, eventId)).toMatchObject({ scoringType: 'time', recorded: 0, runs: 2 });
        await expectUnlocked(page);
    });
});

for (const [label, viewport] of [['phone', { width: 375, height: 812 }], ['desktop', { width: 1280, height: 900 }]]) {
    test.describe(`Locked scoring settings on ${label}`, () => {
        test.use({ viewport });

        test('fit without sideways scrolling and meet WCAG AA', async ({ page }) => {
            const { runIds } = await seed(page, { scoringType: 'points', pointsTracking: 'separate' });
            await page.evaluate((id) => window.dbHelpers.recordRunPoints(id, { headerPoints: 1, heelerPoints: 2 }), runIds[0]);
            await openEdit(page);
            await expectLocked(page);
            await page.waitForTimeout(350);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
            const r = await new AxeBuilder({ page }).include('#modify-event-section').withTags(['wcag2a', 'wcag2aa']).analyze();
            const fails = r.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}: ${n.failureSummary}`));
            expect(fails, fails.join('\n')).toEqual([]);
        });
    });
}
