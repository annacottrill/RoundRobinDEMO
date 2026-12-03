// Record Runs redesign: workflow, focus, drafts, progress, reruns, navigation, scale,
// responsive layout and accessibility. Behaviour regressions live in record.spec.js,
// points.spec.js and record-fixes.spec.js.
const { test, expect } = require('./fixtures');
const AxeBuilder = require('@axe-core/playwright').default;
const { openApp, seedEvent, runCards, confirmModal, toast, openRun } = require('./helpers');

const MODES = {
    time: {},
    together: { scoringType: 'points', pointsTracking: 'together' },
    separate: { scoringType: 'points', pointsTracking: 'separate' },
};

async function openRecord(page, eventId) {
    await page.evaluate(() => window.router.navigate('record'));
    await page.waitForFunction(() => window.router.currentPage === 'record');
    await expect(page.locator(`#record-event-select option[value="${eventId}"]`)).toBeAttached();
    await page.locator('#record-event-select').selectOption(String(eventId));
    await expect(runCards(page).first()).toBeVisible();
}

/** Seed an event with `headers` x `heelers` runs and open it on Record Runs. */
async function setup(page, { mode = 'time', headers = 2, heelers = 2, penalties, names } = {}) {
    await openApp(page);
    const h = names?.headers || Array.from({ length: headers }, (_, i) => `Header ${i + 1}`);
    const l = names?.heelers || Array.from({ length: heelers }, (_, i) => `Heeler ${i + 1}`);
    const id = await seedEvent(page, { name: 'Weekly', headers: h, heelers: l, ...MODES[mode], ...(penalties ? { penalties } : {}) });
    await openRecord(page, id);
    return id;
}

/** Type a result on card i (not recorded). */
async function type(page, mode, i, value) {
    const card = await openRun(page, i);
    if (mode === 'time') await card.locator('input[id^="raw-time-"]').fill(String(value));
    else if (mode === 'together') await card.locator('input[id^="points-"]').fill(String(value));
    else {
        await card.locator('input[id^="header-points-"]').fill(String(value));
        await card.locator('input[id^="heeler-points-"]').fill(String(value));
    }
}
const firstInput = (page, i) => runCards(page).nth(i).locator('input:not([type="checkbox"])').first();
const completedCount = (page) => page.evaluate(() => window.db.runs.filter((r) => r.completed).count());

test.describe('Event selection', () => {
    test('shows the scoring configuration of the selected event', async ({ page }) => {
        await openApp(page);
        const ids = {};
        for (const [mode, label] of [['time', 'Time'], ['together', 'Points · Together'], ['separate', 'Points · Separate']]) {
            ids[mode] = await seedEvent(page, { name: `E ${mode}`, headers: [`H ${mode}`], heelers: [`L ${mode}`], ...MODES[mode] });
        }
        await openRecord(page, ids.time);
        await expect(page.locator('#record-scoring-mode')).toContainText('Time');
        await expect(page.locator('#record-scoring-mode')).toContainText('Penalties: One Leg +5s, Barrier +5s');
        for (const [mode, label] of [['together', 'Points · Together'], ['separate', 'Points · Separate']]) {
            await page.locator('#record-event-select').selectOption(String(ids[mode]));
            await expect(page.locator('#record-scoring-mode')).toContainText(label);
        }
    });

    test('lists only active events, with an empty state when there are none', async ({ page }) => {
        await openApp(page);
        const done = await seedEvent(page, { name: 'Finished', headers: ['H1'], heelers: ['L1'] });
        await page.evaluate((id) => window.dbHelpers.updateEvent(id, { status: 'completed' }), done);
        await page.evaluate(() => window.router.navigate('record'));
        await expect(page.locator('#record-event-select')).toContainText('No active events available');
        await expect(page.locator('#record-event-select')).not.toContainText('Finished');
        await expect(page.locator('#record-no-events')).toBeVisible();
        await page.locator('#record-no-events').getByRole('button', { name: 'Go to Manage Events' }).click();
        await expect(page.locator('#page-events')).toHaveClass(/active/);
    });
});

test.describe('Recording workflow', () => {
    for (const mode of Object.keys(MODES)) {
        test(`${mode}: Enter records the run and focus moves to the next run`, async ({ page }) => {
            await setup(page, { mode });
            await expect(runCards(page).nth(0)).toHaveAttribute('data-next', 'true');
            await type(page, mode, 0, 6);
            await firstInput(page, 0).press('Enter');
            await expect(runCards(page).nth(0)).toHaveAttribute('data-status', 'recorded');
            await expect(firstInput(page, 1)).toBeFocused();
            await expect(runCards(page).nth(1)).toBeInViewport();
            await expect(runCards(page).nth(1)).toHaveAttribute('data-next', 'true');
            await expect(page.locator('#record-live')).toContainText('Run 1 recorded');
        });
    }

    test('Points Separate: Enter in Header Points moves to Heeler Points first', async ({ page }) => {
        await setup(page, { mode: 'separate' });
        const card = runCards(page).first();
        await card.locator('input[id^="header-points-"]').fill('5');
        await card.locator('input[id^="header-points-"]').press('Enter');
        await expect(card.locator('input[id^="heeler-points-"]')).toBeFocused();
        expect(await completedCount(page)).toBe(0);
        await page.keyboard.type('3');
        await page.keyboard.press('Enter');
        await expect(runCards(page).first()).toContainText('Header: 5 · Heeler: 3 · Total: 8');
    });

    test('recording out of order never jumps back to a skipped run', async ({ page }) => {
        await setup(page, { headers: 3, heelers: 2 }); // 6 runs
        await type(page, 'time', 2, 7);
        await runCards(page).nth(2).getByRole('button', { name: 'Record' }).click();
        await expect(firstInput(page, 3)).toBeFocused();            // forward, not back to #1
        await expect(runCards(page).nth(3)).toHaveAttribute('data-next', 'true');
        await expect(runCards(page).nth(0)).toHaveAttribute('data-next', 'false');

        // Recording the last run with skipped runs behind it stays put
        await type(page, 'time', 5, 8);
        await runCards(page).nth(5).getByRole('button', { name: 'Record' }).click();
        await expect(runCards(page).nth(5)).toHaveAttribute('data-status', 'recorded');
        await expect(runCards(page).nth(5)).toBeFocused();
        await expect(runCards(page).nth(0)).toHaveAttribute('data-next', 'true'); // nothing after #6, so #1 is next
    });

    test('does not take focus from another run the user is typing in', async ({ page }) => {
        await setup(page, { headers: 2, heelers: 3 }); // 6 runs
        // Slow saves down so the user can move on before it finishes
        await page.evaluate(() => {
            const original = window.dbHelpers.recordRunTime.bind(window.dbHelpers);
            window.dbHelpers.recordRunTime = async (...args) => { await new Promise((r) => setTimeout(r, 400)); return original(...args); };
        });
        await type(page, 'time', 0, 7);
        await runCards(page).nth(0).getByRole('button', { name: 'Record' }).click();
        await openRun(page, 4); // tap another run while the first is still saving
        await page.keyboard.type('9.5');
        await expect(runCards(page).nth(0)).toHaveAttribute('data-status', 'recorded');
        await expect(firstInput(page, 4)).toBeFocused();
        await expect(firstInput(page, 4)).toHaveValue('9.5');
    });

    for (const [mode, label, result] of [['time', 'No Time', 'NT (No Time)'], ['together', 'No Score', 'NS (No Score)'], ['separate', 'No Score', 'NS (No Score)']]) {
        test(`${mode}: ${label} records immediately and moves on, with no confirmation`, async ({ page }) => {
            await setup(page, { mode });
            await runCards(page).nth(0).getByRole('button', { name: label }).click();
            await expect(runCards(page).nth(0)).toContainText(result);
            await expect(confirmModal(page).modal).toBeHidden();
            await expect(runCards(page).nth(0)).toHaveAttribute('data-status', 'failed');
            await expect(firstInput(page, 1)).toBeFocused();
            await expect(page.locator('#record-progress')).toContainText('1 of 4 runs recorded');
        });
    }
});

test.describe('Stable entry layout and hints', () => {
    for (const viewport of [{ width: 320, height: 700 }, { width: 375, height: 800 }, { width: 768, height: 900 }, { width: 1024, height: 900 }, { width: 1280, height: 900 }, { width: 1440, height: 900 }]) {
        test(`buttons do not move when the final time appears (${viewport.width}px)`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await setup(page, { penalties: [{ name: 'One Leg', seconds: 5 }, { name: 'Barrier', seconds: 5 }, { name: 'Crossfire', seconds: 10 }] });
            const card = runCards(page).first();
            // Positions relative to the page (not the screen), so scrolling a toggle into view doesn't count as movement
            const boxes = async () => Promise.all(['Record', 'No Time'].map((name) => card.getByRole('button', { name })
                .evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; })));
            const before = await boxes();
            await card.locator('input[id^="raw-time-"]').fill('12.34');
            await expect(card.locator('[id^="final-time-value-"]')).toHaveText('12.34');
            await card.getByText('Crossfire (+10s)').click();
            await expect(card.locator('[id^="final-time-value-"]')).toHaveText('22.34');
            expect(await boxes()).toEqual(before);
            await card.locator('input[id^="raw-time-"]').fill('');
            expect(await boxes()).toEqual(before);
        });
    }

    test('a keyboard hint is shown under the progress bar on keyboard/mouse devices', async ({ page }) => {
        await setup(page);
        await expect(page.locator('#record-progress [data-keyboard-hint]')).toBeVisible();
        await expect(page.locator('#record-progress')).toContainText('Press Enter to record a run');
    });
});

test.describe('Up next with reruns', () => {
    // 6 runs. done = recorded run indexes, rerun = indexes then marked for rerun, next = expected Up next index
    const CASES = [
        ['rerun of an earlier run does not take Up next', { done: [0, 1, 2, 3], rerun: [1], next: 4 }],
        ['rerunning the latest run keeps the draw moving forward', { done: [0, 1, 2], rerun: [2], next: 3 }],
        ['rerunning the furthest run does not jump back to a skipped run', { done: [0, 1, 4], rerun: [4], next: 5 }],
        ['skipped runs come before reruns once the end of the draw is reached', { done: [0, 2, 3, 4, 5], rerun: [3], next: 1 }],
        ['a rerun is Up next only when nothing else is left', { done: [0, 1, 2, 3, 4, 5], rerun: [1], next: 1 }],
    ];
    for (const [name, c] of CASES) {
        test(name, async ({ page }) => {
            await openApp(page);
            const id = await seedEvent(page, { name: 'Draw', headers: ['H1', 'H2', 'H3'], heelers: ['L1', 'L2'] });
            await page.evaluate(async ({ id, c }) => {
                const runs = (await window.dbHelpers.getRunsByEvent(id)).sort((a, b) => a.id - b.id);
                for (const i of c.done) await window.dbHelpers.recordRunTime(runs[i].id, { rawTime: 8, finalTime: 8, penalties: [] });
                for (const i of c.rerun) await window.db.runs.update(runs[i].id, { time: null, rawTime: null, penalties: [], completed: false, isRerun: true });
            }, { id, c });
            await openRecord(page, id);
            const next = await runCards(page).evaluateAll((cards) => cards.map((card) => card.dataset.next === 'true'));
            expect(next.indexOf(true)).toBe(c.next);
            expect(next.filter(Boolean)).toHaveLength(1);
            await expect(runCards(page).nth(c.next)).toHaveAttribute('data-expanded', 'true');
        });
    }

    test('a rerun that is up next shows one combined label', async ({ page }) => {
        await openApp(page);
        const id = await seedEvent(page, { name: 'Draw', headers: ['H1'], heelers: ['L1', 'L2'] });
        await page.evaluate(async (id) => {
            const runs = (await window.dbHelpers.getRunsByEvent(id)).sort((a, b) => a.id - b.id);
            for (const run of runs) await window.dbHelpers.recordRunTime(run.id, { rawTime: 8, finalTime: 8, penalties: [] });
            await window.db.runs.update(runs[0].id, { time: null, rawTime: null, penalties: [], completed: false, isRerun: true });
        }, id);
        await openRecord(page, id);
        const card = runCards(page).first();
        await expect(card.getByText('Up next · Rerun · Needs time entry')).toBeVisible();
        await expect(card.locator('[data-flag="next"]')).toBeHidden();      // no second "Up next" pill
    });

    test('marking the latest run for rerun moves Up next forward, not back', async ({ page }) => {
        await setup(page, { headers: 3, heelers: 2 });
        for (let i = 0; i < 3; i++) {
            await type(page, 'time', i, 7 + i);
            await firstInput(page, i).press('Enter');
        }
        await expect(runCards(page).nth(3)).toHaveAttribute('data-next', 'true');
        await runCards(page).nth(2).getByRole('button', { name: 'Rerun run 3' }).click();
        await confirmModal(page).confirm();
        await expect(runCards(page).nth(2)).toHaveAttribute('data-status', 'rerun');
        await expect(runCards(page).nth(3)).toHaveAttribute('data-next', 'true');
        await expect(runCards(page).nth(2)).toHaveAttribute('data-next', 'false');
        await expect(runCards(page).nth(2).locator('.rr-rerun-next')).toBeHidden();
    });
});

test.describe('Collapsed entries', () => {
    test('only the active run is open; tapping a card or its Enter button opens it', async ({ page }) => {
        await setup(page, { headers: 3, heelers: 2 }); // 6 runs
        const expanded = () => runCards(page).evaluateAll((cards) => cards.map((c) => c.dataset.expanded));
        expect(await expanded()).toEqual(['true', 'false', 'false', 'false', 'false', 'false']);
        await expect(runCards(page).nth(3).locator('input[id^="raw-time-"]')).toBeHidden();

        // The Enter time button opens a run and focuses its time; the previous run collapses
        await runCards(page).nth(3).getByRole('button', { name: 'Enter time for run 4' }).click();
        expect(await expanded()).toEqual(['false', 'false', 'false', 'true', 'false', 'false']);
        await expect(firstInput(page, 3)).toBeFocused();
        await expect(runCards(page).nth(3).locator('.rr-run-open')).toBeHidden();

        // A run with unsaved entries stays open when another is opened by tapping its card
        await page.keyboard.type('8.1');
        await runCards(page).nth(5).click({ position: { x: 6, y: 6 } });
        expect(await expanded()).toEqual(['false', 'false', 'false', 'true', 'false', 'true']);
        await expect(firstInput(page, 5)).toBeFocused();

        // Recording moves the open entry forward with focus
        await runCards(page).nth(3).getByRole('button', { name: 'Record' }).click();
        await expect(firstInput(page, 4)).toBeFocused();
        expect(await expanded()).toEqual(['false', 'false', 'false', 'false', 'true', 'false']);
    });

    test('points runs collapse too, with an Enter score button', async ({ page }) => {
        await setup(page, { mode: 'separate' });
        await runCards(page).nth(2).getByRole('button', { name: 'Enter score for run 3' }).click();
        await expect(runCards(page).nth(2).locator('input[id^="header-points-"]')).toBeFocused();
    });
});

test.describe('Unsaved entries', () => {
    test('are marked as unsaved, counted, and cleared once recorded', async ({ page }) => {
        await setup(page);
        await type(page, 'time', 2, 8);
        const card = runCards(page).nth(2);
        await expect(card).toHaveAttribute('data-unsaved', 'true');
        await expect(card.getByText('Unsaved', { exact: true })).toBeVisible();
        await expect(page.locator('#record-progress')).toContainText('1 unsaved');
        await card.getByRole('button', { name: 'Record' }).click();
        await expect(runCards(page).nth(2)).toHaveAttribute('data-unsaved', 'false');
        await expect(page.locator('#record-progress')).not.toContainText('unsaved');
    });

    test('a ticked penalty alone counts as unsaved; unticking clears it', async ({ page }) => {
        await setup(page);
        const card = await openRun(page, 1);
        await card.locator('.rr-penalty').first().click();
        await expect(card).toHaveAttribute('data-unsaved', 'true');
        await card.locator('.rr-penalty').first().click();
        await expect(card).toHaveAttribute('data-unsaved', 'false');
    });

    test('closing or reloading with unsaved entries asks first', async ({ page }) => {
        await setup(page);
        const blocked = () => page.evaluate(() => {
            const e = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(e);
            return e.defaultPrevented;
        });
        expect(await blocked()).toBe(false);
        await type(page, 'time', 0, 5);
        expect(await blocked()).toBe(true);
    });
});

test.describe('Time entry', () => {
    test('final time preview adds every selected penalty; saved penalties come back on Edit', async ({ page }) => {
        const penalties = [{ name: 'One Leg', seconds: 5 }, { name: 'Barrier', seconds: 5 }, { name: 'Crossfire', seconds: 10 }];
        await setup(page, { penalties });
        const card = runCards(page).first();
        const preview = card.locator('[id^="final-time-value-"]');
        await expect(card.locator('[id^="final-time-"]').first()).toBeHidden(); // no valid raw time yet
        await card.locator('input[id^="raw-time-"]').fill('6.25');
        await expect(preview).toHaveText('6.25');
        await card.getByText('One Leg (+5s)').click();
        await card.getByText('Crossfire (+10s)').click();
        await expect(preview).toHaveText('21.25');
        await card.getByText('One Leg (+5s)').click();
        await expect(preview).toHaveText('16.25');
        await card.getByText('One Leg (+5s)').click();
        await card.getByRole('button', { name: 'Record' }).click();

        const saved = await page.evaluate(() => window.db.runs.toArray().then((r) => r[0]));
        expect([saved.rawTime, saved.time, saved.penalties]).toEqual([6.25, 21.25, [true, false, true]]);
        await expect(runCards(page).first()).toContainText('Raw: 6.25s | +5s One Leg | +10s Crossfire');

        await runCards(page).first().getByRole('button', { name: 'Edit' }).click();
        const editing = runCards(page).first();
        await expect(editing.locator('input.penalty-checkbox')).toHaveCount(3);
        await expect(editing.locator('input.penalty-checkbox').nth(0)).toBeChecked();
        await expect(editing.locator('input.penalty-checkbox').nth(1)).not.toBeChecked();
        await expect(editing.locator('input.penalty-checkbox').nth(2)).toBeChecked();
        await expect(editing.locator('[id^="final-time-value-"]')).toHaveText('21.25');
    });

    test('penalties can be toggled from the keyboard', async ({ page }) => {
        await setup(page);
        await firstInput(page, 0).focus();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Space');
        await expect(runCards(page).first().locator('input.penalty-checkbox').first()).toBeChecked();
    });
});

test.describe('Editing', () => {
    for (const mode of Object.keys(MODES)) {
        test(`${mode}: edit mode is distinct, Cancel leaves the result, Save stays on the run`, async ({ page }) => {
            await setup(page, { mode });
            await type(page, mode, 0, 4);
            await firstInput(page, 0).press('Enter');
            await type(page, mode, 1, 5);
            await firstInput(page, 1).press('Enter');
            const before = await page.evaluate(() => window.db.runs.toArray().then((r) => r[0]));

            await runCards(page).first().getByRole('button', { name: 'Edit run 1' }).click();
            const card = runCards(page).first();
            await expect(card).toHaveAttribute('data-status', 'editing');
            await expect(card.getByText('Editing', { exact: true })).toBeVisible();
            await expect(firstInput(page, 0)).toBeFocused();
            await expect(firstInput(page, 0)).toHaveValue('4');
            await type(page, mode, 0, 9);
            await card.getByRole('button', { name: 'Cancel' }).click();
            expect(await page.evaluate(() => window.db.runs.toArray().then((r) => r[0]))).toEqual(before);
            await expect(runCards(page).first().getByRole('button', { name: 'Edit run 1' })).toBeFocused();

            await runCards(page).first().getByRole('button', { name: 'Edit run 1' }).click();
            await type(page, mode, 0, 7);
            await firstInput(page, 0).press('Enter');                 // Enter saves an edit too
            await expect(runCards(page).first()).toHaveAttribute('data-status', 'recorded');
            await expect(runCards(page).first().getByRole('button', { name: 'Edit run 1' })).toBeFocused(); // did not move on
            await expect(firstInput(page, 2)).not.toBeFocused();
        });
    }
});

test.describe('Reruns and progress', () => {
    for (const [mode, keep] of [['time', 'Keep Time'], ['together', 'Keep Score'], ['separate', 'Keep Score']]) {
        test(`${mode}: rerun asks first, stays in place, counts as pending, and completes again`, async ({ page }) => {
            await setup(page, { mode });
            for (let i = 0; i < 4; i++) {
                await type(page, mode, i, 3 + i);
                await firstInput(page, i).press('Enter');
            }
            await expect(page.locator('#record-progress')).toContainText('All 4 runs recorded');
            const names = await runCards(page).allInnerTexts();

            await runCards(page).nth(1).getByRole('button', { name: 'Rerun run 2' }).click();
            const dialog = confirmModal(page);
            await expect(dialog.modal.getByRole('button', { name: 'Mark for Rerun' })).toBeVisible();
            await dialog.modal.getByRole('button', { name: keep }).click();
            expect(await completedCount(page)).toBe(4);

            await runCards(page).nth(1).getByRole('button', { name: 'Rerun run 2' }).click();
            await dialog.modal.getByRole('button', { name: 'Mark for Rerun' }).click();
            const rerun = runCards(page).nth(1);
            await expect(rerun).toHaveAttribute('data-status', 'rerun');
            await expect(rerun).toContainText(mode === 'time' ? 'Rerun · Needs time entry' : 'Rerun · Needs score entry');
            await expect(rerun).toContainText(names[1].split('\n')[1]);   // same team, same position
            await expect(page.locator('#record-progress')).toContainText('3 of 4 runs recorded');
            await expect(page.locator('#record-progress')).toContainText('1 rerun pending');

            await type(page, mode, 1, 9);
            await firstInput(page, 1).press('Enter');
            await expect(runCards(page).nth(1)).toHaveAttribute('data-status', 'recorded');
            await expect(page.locator('#record-progress')).toContainText('All 4 runs recorded');
            await expect(page.locator('#record-progress')).not.toContainText('rerun pending');
        });
    }

    test('recording every run shows the completion state but does not complete the event', async ({ page }) => {
        const id = await setup(page, { headers: 2, heelers: 1 });
        await runCards(page).nth(0).getByRole('button', { name: 'No Time' }).click();
        await expect(page.locator('#record-progress')).toContainText('1 of 2 runs recorded');
        await expect(page.locator('#record-progress')).toContainText('50%');
        await type(page, 'time', 1, 6);
        await firstInput(page, 1).press('Enter');
        await expect(page.locator('#record-progress')).toContainText('All 2 runs recorded');
        await expect(page.locator('#record-progress')).toContainText('mark the event completed from View Results');
        expect(await page.evaluate((id) => window.db.events.get(id).then((e) => e.status), id)).toBe('active');
    });
});

test.describe('View Results and back', () => {
    test('keeps the event, scroll position and unsaved entries', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 700 });
        const id = await setup(page, { headers: 4, heelers: 4 }); // 16 runs
        await type(page, 'time', 0, 6);
        await firstInput(page, 0).press('Enter');
        await type(page, 'time', 9, 8.8);
        await runCards(page).nth(9).scrollIntoViewIfNeeded();
        const scrollBefore = await page.evaluate(() => window.scrollY);
        expect(scrollBefore).toBeGreaterThan(300);

        await page.locator('#see-results-btn').click();
        await expect(page.locator('#results-event-select')).toHaveValue(String(id));
        await expect(confirmModal(page).modal).toBeHidden();

        await page.evaluate(() => window.router.navigate('record'));
        await expect(page.locator('#record-event-select')).toHaveValue(String(id));
        await expect(runCards(page)).toHaveCount(16);
        await expect(firstInput(page, 9)).toHaveValue('8.8');
        await expect(runCards(page).nth(9)).toHaveAttribute('data-unsaved', 'true');
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore - 50);
        expect(await completedCount(page)).toBe(1); // the draft was not recorded
    });

    test('View Results stays on screen while scrolling a long draw', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 700 });
        await setup(page, { headers: 6, heelers: 6 });
        await runCards(page).nth(30).scrollIntoViewIfNeeded();
        await expect(page.locator('#see-results-btn')).toBeInViewport();
        await expect(page.locator('#record-progress')).toBeInViewport();
    });
});

test.describe('Scoring unchanged', () => {
    test('standings from the new screen match the existing calculation', async ({ page }) => {
        const id = await setup(page, { headers: 2, heelers: 2 });
        // Runs: H1&L1, H2&L2, H1&L2, H2&L1
        await type(page, 'time', 0, 6);
        await runCards(page).nth(0).getByText('One Leg (+5s)').click();
        await firstInput(page, 0).press('Enter');                       // 11.00
        await type(page, 'time', 1, 7);
        await firstInput(page, 1).press('Enter');                       // 7.00
        await runCards(page).nth(2).getByRole('button', { name: 'No Time' }).click();
        await type(page, 'time', 3, 9);
        await firstInput(page, 3).press('Enter');                       // 9.00
        const stats = await page.evaluate((id) => window.dbHelpers.getRoperStatistics(id), id);
        const pick = (s) => s.map((r) => [r.name, r.catches, r.noTimes, Number(r.totalTime.toFixed(2))]);
        expect(pick(stats.headers)).toEqual([['Header 2', 2, 0, 16], ['Header 1', 1, 1, 11]]);
        expect(pick(stats.heelers)).toEqual([['Heeler 1', 2, 0, 20], ['Heeler 2', 1, 1, 7]]);
    });
});

test.describe('Large events', () => {
    test('a 400-run draw renders quickly and recording only redraws the changed cards', async ({ page }) => {
        test.slow();
        await openApp(page);
        const h = Array.from({ length: 20 }, (_, i) => `Header ${i + 1}`);
        const l = Array.from({ length: 20 }, (_, i) => `Heeler ${i + 1}`);
        const id = await seedEvent(page, { name: 'Huge', headers: h, heelers: l });
        await page.evaluate(() => window.router.navigate('record'));
        await expect(page.locator(`#record-event-select option[value="${id}"]`)).toBeAttached();
        const start = Date.now();
        await page.locator('#record-event-select').selectOption(String(id));
        await expect(runCards(page)).toHaveCount(400);
        expect(Date.now() - start).toBeLessThan(3000);

        // Tag a distant card; if it survives recording, it was not redrawn
        await page.evaluate(() => { document.querySelectorAll('#record-teams-list > li')[350].__marker = true; });
        await type(page, 'time', 0, 6);
        const t0 = Date.now();
        await firstInput(page, 0).press('Enter');
        await expect(firstInput(page, 1)).toBeFocused();
        expect(Date.now() - t0).toBeLessThan(1500);
        expect(await page.evaluate(() => document.querySelectorAll('#record-teams-list > li')[350].__marker === true)).toBe(true);
        await expect(page.locator('#record-progress')).toContainText('1 of 400 runs recorded');
    });
});

const LONG = {
    headers: ['Maximiliano Bartholomew Featherstonehaugh-Montgomery', 'Jo'],
    heelers: ['Christopherson-Vanderbilt Alexandria Josephine', 'Al'],
};
const SIX_PENALTIES = ['One Leg', 'Barrier', 'Crossfire', 'Broken Barrier', 'Late Catch', 'Rope Burn'].map((name) => ({ name, seconds: 5 }));

for (const [label, viewport] of [['small phone', { width: 320, height: 640 }], ['phone', { width: 375, height: 812 }], ['tablet', { width: 768, height: 1024 }], ['desktop', { width: 1280, height: 900 }]]) {
    test.describe(`Record Runs on ${label}`, () => {
        test.use({ viewport });

        test('long names and six penalties fit without sideways scrolling; touch targets are large', async ({ page }) => {
            await setup(page, { names: LONG, penalties: SIX_PENALTIES });
            await type(page, 'time', 0, 6);
            await firstInput(page, 0).press('Enter');
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
            const minHeight = viewport.width < 640 ? 44 : 36;
            const targets = [
                runCards(page).nth(1).getByRole('button', { name: 'Record' }),
                runCards(page).nth(1).getByRole('button', { name: 'No Time' }),
                runCards(page).nth(1).locator('.rr-penalty-chip').nth(5),
                runCards(page).nth(0).getByRole('button', { name: 'Edit run 1' }),
                page.locator('#see-results-btn'),
            ];
            for (const target of targets) {
                const box = await target.boundingBox();
                expect(box.height).toBeGreaterThanOrEqual(minHeight);
                expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
            }
        });

        test('meets WCAG AA in every run state', async ({ page }) => {
            await setup(page, { headers: 3, heelers: 2 });
            await type(page, 'time', 0, 6);
            await firstInput(page, 0).press('Enter');                                  // recorded
            await runCards(page).nth(1).getByRole('button', { name: 'No Time' }).click(); // NT
            await type(page, 'time', 2, 7);
            await firstInput(page, 2).press('Enter');
            await runCards(page).nth(2).getByRole('button', { name: 'Rerun run 3' }).click();
            await confirmModal(page).confirm();                                         // rerun
            await type(page, 'time', 4, 8);                                             // unsaved
            await runCards(page).nth(0).getByRole('button', { name: 'Edit run 1' }).click(); // editing
            await page.waitForTimeout(400);
            const results = await new AxeBuilder({ page }).include('#page-record').withTags(['wcag2a', 'wcag2aa']).analyze();
            const fails = results.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}: ${n.failureSummary}`));
            expect(fails, fails.join('\n')).toEqual([]);
        });
    });
}
