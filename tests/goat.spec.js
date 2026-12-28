// Goat Roping mode: draw rules, rounds, results, extra draws and the app switch.
const { test } = require('./fixtures');
const { expect } = require('@playwright/test');
const { openApp, confirmModal, toast } = require('./helpers');

/** Add goat ropers straight into the goat database. Returns ids in the same order. */
async function seedGoatRopers(page, names) {
    return page.evaluate(async (list) => {
        const ids = [];
        for (const n of list) ids.push(await window.goatData.addRoper(n));
        return ids;
    }, names);
}

/** Choose heading/heeling counts for a roper on the Entries & Draw page. */
async function setEntry(page, name, heading, heeling) {
    const row = page.locator('.goat-entry-row', { hasText: name });
    await row.getByLabel('Heading entries').selectOption(String(heading));
    await row.getByLabel('Heeling entries').selectOption(String(heeling));
}

/** Record a raw time (optionally with penalties) on the run card for a team. */
async function recordRun(page, cardIndex, { time, penalties = [], noTime = false }) {
    const card = page.locator('.goat-run-card').nth(cardIndex);
    if (noTime) {
        await card.getByRole('button', { name: 'No Time' }).click();
        await confirmModal(page).confirm();
    } else {
        await card.getByLabel('Raw time (seconds)').fill(String(time));
        for (const p of penalties) await card.getByLabel(new RegExp(p)).check();
        await card.getByRole('button', { name: 'Record' }).click();
    }
    await expect(page.locator('.goat-run-card').nth(cardIndex)).toHaveClass(/border-green-300/);
}

test.describe('Goat Roping draw rules', () => {
    test('random draws never pair a roper with themselves, never repeat a team, and flag extra draws', async ({ page }) => {
        await openApp(page, 'goat-home');
        const result = await page.evaluate(() => {
            const D = window.goatDraw;
            const entries = [
                { roperId: 1, heading: 2, heeling: 2 },
                { roperId: 2, heading: 2, heeling: 0 },
                { roperId: 3, heading: 0, heeling: 1 },
                { roperId: 4, heading: 1, heeling: 1 },
                { roperId: 5, heading: 0, heeling: 3 },
                { roperId: 6, heading: 3, heeling: 1 }
            ];
            // 8 heading, 8 heeling: even
            const problems = [];
            for (let i = 0; i < 300; i++) {
                const { teams, error } = D.drawTeams(entries);
                if (error) { problems.push(error); continue; }
                const seen = new Set();
                const heads = {}; const heels = {};
                teams.forEach(t => {
                    if (t.headerId === t.heelerId) problems.push('self pair');
                    const key = `${t.headerId}-${t.heelerId}`;
                    if (seen.has(key)) problems.push('repeat team');
                    seen.add(key);
                    if (t.extra) problems.push('unexpected extra');
                    heads[t.headerId] = (heads[t.headerId] || 0) + 1;
                    heels[t.heelerId] = (heels[t.heelerId] || 0) + 1;
                });
                entries.forEach(e => {
                    if ((heads[e.roperId] || 0) !== e.heading || (heels[e.roperId] || 0) !== e.heeling) problems.push('wrong counts');
                });
            }

            // Uneven: 5 heading, 3 heeling, so 2 heelers get drawn again
            const uneven = [
                { roperId: 1, heading: 2, heeling: 1 },
                { roperId: 2, heading: 2, heeling: 1 },
                { roperId: 3, heading: 1, heeling: 1 },
                { roperId: 4, heading: 0, heeling: 0 }
            ];
            const extraCounts = [];
            for (let i = 0; i < 200; i++) {
                const { teams, error } = D.drawTeams(uneven);
                if (error) { problems.push(error); continue; }
                if (teams.length !== 5) problems.push('wrong team count');
                const extras = teams.filter(t => t.extra);
                extraCounts.push(extras.length);
                extras.forEach(t => {
                    if (t.extra.side !== 'heeler' || t.extra.roperId !== t.heelerId) problems.push('extra on wrong side');
                });
                const seen = new Set();
                teams.forEach(t => {
                    if (t.headerId === t.heelerId) problems.push('self pair (uneven)');
                    const key = `${t.headerId}-${t.heelerId}`;
                    if (seen.has(key)) problems.push('repeat team (uneven)');
                    seen.add(key);
                });
            }
            return { problems: [...new Set(problems)], extraCounts: [...new Set(extraCounts)] };
        });
        expect(result.problems).toEqual([]);
        expect(result.extraCounts).toEqual([2]);
    });

    test('the Round 1 order spreads ropers out without falling into a set rotation', async ({ page }) => {
        await openApp(page, 'goat-home');
        const result = await page.evaluate(() => {
            const D = window.goatDraw;
            const field = spec => spec.flatMap(([count, heading, heeling]) => Array.from({ length: count }, () => ({ heading, heeling })))
                .map((e, i) => ({ roperId: i + 1, ...e }));
            const draws = (spec, n = 60) => Array.from({ length: n }, () => D.drawTeams(field(spec)).teams);
            const fewest = teams => Math.min(...teams.map(t => D.minRunsBetween(t)));

            // 5 headers roping 4 times each: the tightest spacing only works as a fixed rotation
            // (A B C D E A B C D E...). The draw should leave slack and mix the headers up.
            const tight = draws([[5, 4, 0], [10, 0, 2]]);
            const rotations = tight.filter(teams => {
                const heads = teams.map(t => t.headerId);
                return heads.every((h, i) => i < 5 || h === heads[i - 5]);
            }).length;

            return {
                target: D.MIN_RUNS_BETWEEN,
                big: fewest(draws([[30, 2, 2]])),        // 60 teams: room for 5 between
                singles: fewest(draws([[20, 1, 1]])),    // 20 teams, 2 goes each
                tight: fewest(tight),
                rotations,
                small: fewest(draws([[6, 2, 2]]))        // 12 teams: tight, but never back to back
            };
        });
        expect(result.target).toBe(5);
        expect(result.big).toBeGreaterThanOrEqual(5);
        expect(result.singles).toBeGreaterThanOrEqual(5);
        expect(result.tight).toBeGreaterThanOrEqual(3);
        expect(result.rotations).toBe(0);
        expect(result.small).toBeGreaterThanOrEqual(1);
    });

    test('entry checks catch the 4-entry cap and impossible draws', async ({ page }) => {
        await openApp(page, 'goat-home');
        const errors = await page.evaluate(() => {
            const D = window.goatDraw;
            const names = { 1: 'Joe', 2: 'Sam', 3: 'Ty' };
            return {
                overCap: D.checkEntries([{ roperId: 1, heading: 3, heeling: 2 }, { roperId: 2, heading: 1, heeling: 1 }], names).errors,
                tooFewPartners: D.checkEntries([{ roperId: 1, heading: 3, heeling: 0 }, { roperId: 2, heading: 0, heeling: 2 }, { roperId: 3, heading: 0, heeling: 1 }], names).errors,
                ok: D.checkEntries([{ roperId: 1, heading: 2, heeling: 1 }, { roperId: 2, heading: 1, heeling: 1 }, { roperId: 3, heading: 1, heeling: 1 }], names).errors
            };
        });
        expect(errors.overCap.join(' ')).toContain('Joe has 5 entries');
        expect(errors.tooFewPartners.join(' ')).toContain('Joe is heading 3 times, but only 2 other people are heeling. A team can only be drawn once, so Joe can head 2 times at most.');
        expect(errors.ok).toEqual([]);
    });

    test('standings rank teams that caught all 3 by total time and share places on ties', async ({ page }) => {
        await openApp(page, 'goat-home');
        const rows = await page.evaluate(() => {
            const D = window.goatDraw;
            const teams = [1, 2, 3, 4].map(id => ({ id, drawOrder: id }));
            const run = (teamId, round, time) => ({ teamId, round, completed: true, noTime: time === null, time });
            const runs = [
                run(1, 1, 8), run(1, 2, 8), run(1, 3, 8),      // 24 on 3
                run(2, 1, 6), run(2, 2, 6), run(2, 3, null),   // out in short go, 12 on 2
                run(3, 1, 9), run(3, 2, 7), run(3, 3, 8),      // 24 on 3 (tie)
                run(4, 1, null)                                // out in round 1
            ];
            return D.standings(teams, runs).map(r => ({ id: r.team.id, place: r.place, catches: r.catches, total: r.total }));
        });
        expect(rows).toEqual([
            { id: 1, place: 1, catches: 3, total: 24 },
            { id: 3, place: 1, catches: 3, total: 24 },
            { id: 2, place: 3, catches: 2, total: 12 },
            { id: 4, place: null, catches: 0, total: 0 }
        ]);
    });

    test('results show the top 10 places first, keeping every team tied for 10th', async ({ page }) => {
        await openApp(page, 'goat-home');
        const result = await page.evaluate(() => {
            const D = window.goatDraw;
            // 14 teams caught round 1 with times 1..14, except teams 10 and 11 tie at 10; team 15 missed.
            const teams = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, drawOrder: i + 1 }));
            const times = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 12, 13, 14];
            const runs = times.map((t, i) => ({ teamId: i + 1, round: 1, completed: true, noTime: false, time: t }));
            runs.push({ teamId: 15, round: 1, completed: true, noTime: true, time: null });
            const top = D.topPlaces(D.standings(teams, runs));
            return { count: top.length, lastPlaces: top.slice(-2).map(r => r.place), ids: top.map(r => r.team.id) };
        });
        expect(result.count).toBe(11);
        expect(result.lastPlaces).toEqual([10, 10]);
        expect(result.ids).not.toContain(15);
    });

    test('short go shows the leader and the time each remaining team needs', async ({ page }) => {
        await openApp(page, 'goat-home');
        const picture = await page.evaluate(() => {
            const D = window.goatDraw;
            const teams = [1, 2, 3].map(id => ({ id, drawOrder: id }));
            const run = (teamId, round, time, completed = true) => ({ teamId, round, completed, noTime: completed && time === null, time });
            const base = [
                run(1, 1, 10), run(1, 2, 10),   // 20 on 2, ropes first
                run(2, 1, 8), run(2, 2, 7),     // 15 on 2
                run(3, 1, 6), run(3, 2, 5)      // 11 on 2, ropes last
            ];
            const before = D.shortGoPicture(teams, [...base, run(1, 3, null, false), run(2, 3, null, false), run(3, 3, null, false)]);
            const after = D.shortGoPicture(teams, [...base, run(1, 3, 6), run(2, 3, null, false), run(3, 3, null, false)]);
            const slowLeader = D.shortGoPicture(teams, [...base, run(1, 3, 6), run(2, 3, 12), run(3, 3, null, false)]);
            return {
                beforeLeader: before.leader,
                beforeNeeds: before.needs[2],
                leaderTotal: after.leader.total,
                need2: after.needs[2],
                need3: after.needs[3],
                slow: slowLeader.needs[3]
            };
        });
        expect(picture.beforeLeader).toBeNull();
        expect(picture.beforeNeeds).toEqual({ onTwo: 15, beat: null, canWin: true });
        expect(picture.leaderTotal).toBe(26);
        expect(picture.need2).toEqual({ onTwo: 15, beat: 11, canWin: true });
        expect(picture.need3).toEqual({ onTwo: 11, beat: 15, canWin: true });
        expect(picture.slow).toEqual({ onTwo: 11, beat: 15, canWin: true });
    });
});

test.describe('Goat Roping app', () => {
    test('the Goat Roping help page opens from the menu, one section at a time', async ({ page }) => {
        await openApp(page, 'goat-home');
        await page.locator('#sidebar a[data-page="goat-help"], [data-mode-nav="goat"] a[data-page="goat-help"]').first().click({ force: true });
        await page.waitForFunction(() => window.router.currentPage === 'goat-help');
        await expect(page.getByRole('heading', { name: 'How to Use Goat Roping' })).toBeVisible();
        // Goat menu stays showing, Round Robin help isn't used
        await expect(page.locator('#page-help')).not.toHaveClass(/active/);

        const faqs = page.locator('#goat-help-faqs');
        const steps = page.locator('#goat-help-workflow');
        await expect(faqs.locator('.goat-faq').first()).toBeHidden();
        await faqs.locator('summary').click();
        await expect(faqs.getByText("What's an extra draw?")).toBeVisible();
        await expect(faqs.locator('.goat-faq')).toHaveCount(14);
        // Opening another section closes the FAQs
        await steps.locator('summary').click();
        await expect(steps.getByRole('heading', { name: 'Draw teams' })).toBeVisible();
        await expect(faqs).not.toHaveAttribute('open', '');
        // Links in the guide go to the goat pages
        await steps.getByRole('link', { name: 'Manage Ropers' }).click();
        await page.waitForFunction(() => window.router.currentPage === 'goat-ropers');
    });

    test('the header switch moves between Round Robin and Goat Roping and is remembered', async ({ page }) => {
        await openApp(page, 'home');
        await expect(page.locator('#sidebar [data-mode-nav="roundrobin"]')).toBeVisible();

        await page.locator('header:visible .mode-switch-btn[data-mode="goat"]').click();
        await expect(page.locator('#page-goat-home')).toHaveClass(/active/);
        await expect(page.locator('#sidebar [data-mode-nav="goat"]')).toBeVisible();
        await expect(page.locator('#sidebar [data-mode-nav="roundrobin"]')).toBeHidden();
        await expect(page.locator('header:visible [data-mode-title]')).toHaveText('Goat Roping');

        // Opening the app with no page in the address comes back to Goat Roping
        await page.goto('/');
        await page.waitForFunction(() => window.router && window.router.currentPage === 'goat-home');

        await page.locator('header:visible .mode-switch-btn[data-mode="roundrobin"]').click();
        await expect(page.locator('#page-home')).toHaveClass(/active/);
        await expect(page.locator('header:visible [data-mode-title]')).toHaveText('Team Roping Round Robin');
    });

    test('Goat Roping data is kept apart from Round Robin data', async ({ page }) => {
        await openApp(page, 'goat-ropers');
        await page.getByPlaceholder('Roper name', { exact: true }).fill('Joe');
        await page.getByRole('button', { name: 'Add roper' }).click();
        await expect(page.locator('.goat-roper-row', { hasText: 'Joe' })).toBeVisible();

        const rrRopers = await page.evaluate(() => window.dbHelpers.getAllRopers());
        expect(rrRopers).toEqual([]);

        // Duplicate names are blocked
        await page.getByPlaceholder('Roper name', { exact: true }).fill('joe');
        await page.getByRole('button', { name: 'Add roper' }).click();
        await expect(toast(page, 'There is already a roper named')).toBeVisible();
    });

    test('full event: entries, draw with an extra draw, three rounds and results', async ({ page }) => {
        await openApp(page, 'goat-home');
        await seedGoatRopers(page, ['Joe', 'Sam', 'Ty', 'Wade']);
        await page.goto('/#goat-events');
        await page.waitForFunction(() => window.router.currentPage === 'goat-events');
        await expect(page.locator('.goat-entry-row')).toHaveCount(4);

        // Default penalty is a 5 second leg
        await expect(page.locator('.goat-penalty-name')).toHaveValue('One Leg');
        await expect(page.locator('.goat-penalty-seconds')).toHaveValue('5');

        await page.getByLabel('Event name').fill('Friday Goats');
        // Heading: Joe 2, Sam 1, Wade 1 = 4. Heeling: Ty 1, Wade 1, Joe 1 = 3, so one extra heeler.
        await setEntry(page, 'Joe', 2, 1);
        await setEntry(page, 'Sam', 1, 0);
        await setEntry(page, 'Ty', 0, 1);
        await setEntry(page, 'Wade', 1, 1);
        await expect(page.locator('#goat-entry-summary')).toContainText('4 teams');
        // Entered ropers are highlighted; set Ty back to 0 and the highlight goes
        await expect(page.locator('.goat-entry-row.goat-entered')).toHaveCount(4);
        await setEntry(page, 'Ty', 0, 0);
        await expect(page.locator('.goat-entry-row', { hasText: 'Ty' })).not.toHaveClass(/goat-entered/);
        await setEntry(page, 'Ty', 0, 1);
        await expect(page.locator('.goat-entry-row', { hasText: 'Ty' })).toHaveClass(/goat-entered/);
        await expect(page.locator('#goat-entry-summary')).not.toContainText('drawn again');

        // Over the cap: only the row count turns red while filling in the form...
        await setEntry(page, 'Joe', 4, 1);
        const joeTotal = page.locator('.goat-entry-row', { hasText: 'Joe' }).locator('.goat-entry-total');
        await expect(joeTotal).toHaveText('5');
        await expect(joeTotal).toHaveClass(/text-red-700/);
        await expect(page.locator('#goat-entry-summary')).not.toContainText('Joe has 5 entries');
        await expect(page.locator('#goat-draw-warnings')).toHaveCount(0);
        // ...but pressing Draw teams shows a warning and doesn't draw
        await page.locator('#goat-draw-btn').click();
        await expect(page.locator('#goat-draw-warnings')).toContainText('Joe has 5 entries. Each roper can enter up to 4 times.');
        await expect(page.locator('.goat-draw-team')).toHaveCount(0);
        // Fixing it clears the warning straight away
        await setEntry(page, 'Joe', 2, 1);
        await expect(joeTotal).not.toHaveClass(/text-red-700/);
        await expect(page.locator('#goat-draw-warnings')).toHaveCount(0);

        await page.locator('#goat-draw-btn').click();
        await expect(toast(page, 'drawn: 4 teams')).toBeVisible();
        await expect(page.locator('.goat-draw-team')).toHaveCount(4);
        await expect(page.locator('#goat-draw-list .goat-extra-badge')).toHaveCount(1);

        // Record round 1: first three catch (one with a leg), the last one is a no time
        await page.getByRole('button', { name: 'Record runs' }).click();
        await expect(page.locator('#page-goat-record')).toHaveClass(/active/);
        await expect(page.locator('.goat-run-card')).toHaveCount(4);
        await recordRun(page, 0, { time: 7.5, penalties: ['One Leg'] });
        await expect(page.locator('.goat-run-card').nth(0)).toContainText('Round 1: 12.50s');
        await expect(page.locator('.goat-run-card').nth(0).locator('.goat-run-total')).toHaveCount(0);
        await recordRun(page, 1, { time: 6 });
        await recordRun(page, 2, { time: 9 });
        await recordRun(page, 3, { noTime: true });

        await expect(page.getByText('3 teams caught and move on to Round 2')).toBeVisible();
        await page.getByRole('button', { name: 'Start Round 2' }).click();
        await expect(page.locator('.goat-run-card')).toHaveCount(3);

        // Round 1 is locked against catch/no-time changes now, but times can be fixed
        await page.getByRole('button', { name: 'Round 1', exact: true }).click();
        await page.locator('.goat-run-card').nth(1).getByRole('button', { name: 'Edit' }).click();
        await page.locator('.goat-run-card').nth(1).getByRole('button', { name: 'No Time' }).click();
        await expect(toast(page, "can't change between a catch and a no time")).toBeVisible();
        await page.locator('.goat-run-card').nth(1).getByLabel('Raw time (seconds)').fill('6.5');
        await page.locator('.goat-run-card').nth(1).getByRole('button', { name: 'Save' }).click();
        await expect(page.locator('.goat-run-card').nth(1)).toContainText('Round 1: 6.50s');

        // Round 2: two catch
        await page.getByRole('button', { name: 'Round 2', exact: true }).click();
        // Typing shows the round time and the running total
        await page.locator('.goat-run-card').nth(0).getByLabel('Raw time (seconds)').fill('8');
        await expect(page.locator('#goat-final-' + await page.locator('.goat-run-card').nth(0).getAttribute('data-run')))
            .toHaveText('Round 2 time: 8.00s · Total on 2: 20.50s (R1 12.50 + R2 8.00)');
        await recordRun(page, 0, { time: 8 });
        await expect(page.locator('.goat-run-card').nth(0).locator('.goat-run-time')).toHaveText('Round 2: 8.00s');
        await expect(page.locator('.goat-run-card').nth(0).locator('.goat-run-total')).toContainText('Total on 2: 20.50s');
        await expect(page.locator('.goat-run-card').nth(0).locator('.goat-run-total')).toContainText('(R1 12.50 + R2 8.00)');
        await recordRun(page, 1, { time: 7 });
        await recordRun(page, 2, { noTime: true });
        await page.getByRole('button', { name: 'Start Short Go' }).click();
        await expect(page.locator('.goat-run-card')).toHaveCount(2);
        // Slowest first: the 20.50-on-2 team ropes before the 13.50-on-2 team
        await expect(page.locator('#goat-short-go-leader')).toContainText('The first team to catch sets the time to beat');
        await recordRun(page, 0, { time: 5 });
        await expect(page.locator('#goat-short-go-leader')).toContainText('25.50 on 3');
        await expect(page.locator('#goat-short-go-leader .goat-time-to-beat')).toHaveText('Short go time to beat: 12.00');
        await expect(page.locator('.goat-run-card').nth(1).locator('.goat-need')).toContainText('needs under 12.00 to win');
        // Typing a time previews whether it takes the lead
        await page.locator('.goat-run-card').nth(1).getByLabel('Raw time (seconds)').fill('6');
        await expect(page.locator('#goat-final-' + await page.locator('.goat-run-card').nth(1).getAttribute('data-run'))).toHaveText('Short Go time: 6.00s · Total on 3: 19.50s (R1 6.50 + R2 7.00 + R3 6.00), takes the lead');
        await recordRun(page, 1, { time: 6 });
        await expect(page.locator('#goat-short-go-leader')).toContainText('19.50 on 3');
        await expect(page.getByText('The short go is done.')).toBeVisible();

        await page.getByRole('button', { name: 'View results' }).click();
        await expect(page.locator('#page-goat-results')).toHaveClass(/active/);
        const rows = page.locator('.goat-result-row');
        await expect(rows).toHaveCount(4);
        await expect(rows.nth(0)).toContainText('1st');
        await expect(rows.nth(0)).toContainText('caught all 3');
        await expect(rows.nth(1)).toContainText('caught all 3');
        await expect(rows.nth(2)).toContainText('out in Round 2');
        await expect(rows.nth(3)).toContainText('out in Round 1');
        // The team that never caught isn't placed, so it sits under "Other teams", collapsed
        await expect(page.locator('#goat-other-teams summary')).toHaveText('Other teams (1)');
        await expect(page.locator('#goat-other-teams .goat-result-row')).toHaveCount(1);
        await expect(page.locator('#goat-other-teams .goat-result-row')).toBeHidden();

        // The extra draw is listed so fees can be collected
        await expect(page.locator('#goat-extra-list li')).toHaveCount(1);
        await expect(page.locator('#goat-extra-list')).toContainText('heeling');

        // CSV export
        const download = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Export CSV' }).click();
        const file = await download;
        expect(file.suggestedFilename()).toMatch(/^Friday_Goats_.*_goat_results\.csv$/);
    });

    test('missing details are listed together when Draw teams is pressed', async ({ page }) => {
        await openApp(page, 'goat-events');
        await expect(page.locator('#goat-entry-summary')).toContainText('Choose heading and heeling entries above');
        await page.locator('#goat-draw-btn').click();
        const warnings = page.locator('#goat-draw-warnings');
        await expect(warnings).toContainText('Give the event a name.');
        await expect(warnings).toContainText('Add at least one heading entry.');
        await expect(warnings).toContainText('Add at least one heeling entry.');
        await page.getByLabel('Event name').fill('Named');
        await expect(warnings).not.toContainText('Give the event a name.');
    });

    test('redraw is allowed before any run is recorded, then locked', async ({ page }) => {
        await openApp(page, 'goat-home');
        await seedGoatRopers(page, ['Joe', 'Sam', 'Ty']);
        await page.goto('/#goat-events');
        await page.waitForFunction(() => window.router.currentPage === 'goat-events');
        await page.getByLabel('Event name').fill('Redraw Test');
        await setEntry(page, 'Joe', 1, 1);
        await setEntry(page, 'Sam', 1, 1);
        await setEntry(page, 'Ty', 1, 1);
        await page.locator('#goat-draw-btn').click();
        await expect(page.locator('.goat-draw-team')).toHaveCount(3);

        await page.getByRole('button', { name: 'Redraw' }).click();
        await confirmModal(page).confirm();
        await expect(toast(page, 'New draw made')).toBeVisible();

        await page.getByRole('button', { name: 'Record runs' }).click();
        await recordRun(page, 0, { time: 7 });
        await page.goto('/#goat-events');
        await page.waitForFunction(() => window.router.currentPage === 'goat-events');
        await page.getByRole('button', { name: 'Draw', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Redraw' })).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Edit entries' })).toBeDisabled();
    });

    test('entries can be edited after the draw, which redraws the teams', async ({ page }) => {
        await openApp(page, 'goat-home');
        await seedGoatRopers(page, ['Joe', 'Sam', 'Ty', 'Wade']);
        await page.goto('/#goat-events');
        await page.waitForFunction(() => window.router.currentPage === 'goat-events');
        await page.getByLabel('Event name').fill('Edit Test');
        await setEntry(page, 'Joe', 1, 1);
        await setEntry(page, 'Sam', 1, 1);
        await setEntry(page, 'Ty', 1, 1);
        await page.locator('#goat-draw-btn').click();
        await expect(page.locator('.goat-draw-team')).toHaveCount(3);

        // The form comes back with the event's details and counts
        await page.getByRole('button', { name: 'Edit entries' }).click();
        await expect(page.getByRole('heading', { name: 'Edit Entries' })).toBeVisible();
        await expect(page.getByLabel('Event name')).toHaveValue('Edit Test');
        await expect(page.locator('.goat-entry-row.goat-entered')).toHaveCount(3);
        await expect(page.locator('.goat-entry-row', { hasText: 'Joe' }).getByLabel('Heading entries')).toHaveValue('1');

        // Add Wade and take Ty out, then save
        await setEntry(page, 'Wade', 1, 1);
        await setEntry(page, 'Ty', 0, 0);
        await page.getByRole('button', { name: 'Save and redraw teams' }).click();
        await confirmModal(page).confirm();
        await expect(toast(page, '"Edit Test" updated and redrawn: 3 teams')).toBeVisible();
        await expect(page.locator('#goat-draw-list')).toContainText('Wade');
        await expect(page.locator('#goat-draw-list')).not.toContainText('Ty');
        // Still one event, and the form is back to creating a new one
        const stored = await page.evaluate(async () => (await window.goatData.getEvents()).map(e => e.entries.map(x => x.roperId).length));
        expect(stored).toEqual([3]);
        await expect(page.getByRole('heading', { name: 'Create a Goat Roping Event' })).toBeVisible();

        // Cancel leaves the event untouched
        await page.getByRole('button', { name: 'Edit entries' }).click();
        await page.getByRole('button', { name: 'Cancel editing' }).click();
        await expect(page.getByRole('heading', { name: 'Create a Goat Roping Event' })).toBeVisible();
        await expect(page.locator('.goat-entry-row.goat-entered')).toHaveCount(0);
    });

    test('clearing data in Goat Roping mode leaves Round Robin data alone', async ({ page }) => {
        await openApp(page, 'goat-home');
        await page.evaluate(async () => {
            await window.dbHelpers.addRoper({ name: 'RR Header', position: 'header', skillLevel: 5 });
            await window.goatData.addRoper('Goat Roper');
        });
        await page.locator('#sidebar').getByRole('button', { name: 'Clear All Data' }).click();
        await expect(page.locator('#clear-data-app-name')).toHaveText('Goat Roping');
        await page.locator('#clear-data-confirm-input').fill('DELETE');
        await page.locator('#clear-data-modal-confirm').click();
        await expect(toast(page, 'All Goat Roping data has been cleared')).toBeVisible();

        const counts = await page.evaluate(async () => ({
            goat: (await window.goatData.getRopers()).length,
            rr: (await window.dbHelpers.getAllRopers()).length
        }));
        expect(counts).toEqual({ goat: 0, rr: 1 });
    });
});
