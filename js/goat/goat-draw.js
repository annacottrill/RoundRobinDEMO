/**
 * Goat Roping: draw and standings logic (no DOM, no database).
 *
 * Format:
 * - Each roper buys up to 4 entries in total, split however they like between heading and heeling.
 * - Heading entries are randomly paired with heeling entries. Nobody ropes with themselves and
 *   no header/heeler pair is drawn twice.
 * - If one side has fewer entries, ropers on that side are randomly drawn again to fill the gap.
 *   Those teams are flagged as an "extra draw" (the roper may owe a fee for the extra go).
 * - Round 1: every team ropes. Round 2: teams that caught in round 1. Short go (round 3): teams
 *   that caught in rounds 1 and 2. Lowest total time on 3 wins.
 */
(function () {
    const MAX_ENTRIES = 4;
    const ROUNDS = 3;
    const ROUND_NAMES = { 1: 'Round 1', 2: 'Round 2', 3: 'Short Go' };

    function shuffle(array, random = Math.random) {
        const a = [...array];
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    /** Keep only entries with at least one go, with whole-number counts. */
    function normalizeEntries(entries) {
        return entries
            .map(e => ({
                roperId: e.roperId,
                heading: Math.max(0, parseInt(e.heading, 10) || 0),
                heeling: Math.max(0, parseInt(e.heeling, 10) || 0)
            }))
            .filter(e => e.heading + e.heeling > 0);
    }

    /**
     * Summarize entries and list anything that makes a draw impossible.
     * @param {{roperId:number, heading:number, heeling:number}[]} entries
     * @param {Object<number,string>} names - roperId -> name, for messages
     */
    function checkEntries(entries, names = {}) {
        const list = normalizeEntries(entries);
        const name = id => names[id] || `Roper ${id}`;
        const errors = [];

        const headingTotal = list.reduce((s, e) => s + e.heading, 0);
        const heelingTotal = list.reduce((s, e) => s + e.heeling, 0);
        const headers = list.filter(e => e.heading > 0);
        const heelers = list.filter(e => e.heeling > 0);

        if (headingTotal === 0) errors.push('Add at least one heading entry.');
        if (heelingTotal === 0) errors.push('Add at least one heeling entry.');
        const bothSides = headingTotal > 0 && heelingTotal > 0;

        // One message per roper: the entry cap first, then the partner limit.
        // A roper can only rope with each partner once, and never with themselves.
        const times = n => `${n} ${n === 1 ? 'time' : 'times'}`;
        list.forEach(e => {
            const who = name(e.roperId);
            if (e.heading + e.heeling > MAX_ENTRIES) {
                errors.push(`${who} has ${e.heading + e.heeling} entries. Each roper can enter up to ${MAX_ENTRIES} times.`);
                return;
            }
            if (!bothSides) return; // the "add at least one" message covers this
            const otherHeelers = heelers.filter(h => h.roperId !== e.roperId).length;
            const otherHeaders = headers.filter(h => h.roperId !== e.roperId).length;
            if (e.heading > otherHeelers) {
                errors.push(otherHeelers === 0
                    ? `${who} is the only one heeling, so there's nobody for ${who} to head for. Add another heeler or remove ${who}'s heading entries.`
                    : `${who} is heading ${times(e.heading)}, but only ${otherHeelers} other ${otherHeelers === 1 ? 'person is' : 'people are'} heeling. A team can only be drawn once, so ${who} can head ${times(otherHeelers)} at most.`);
            }
            if (e.heeling > otherHeaders) {
                errors.push(otherHeaders === 0
                    ? `${who} is the only one heading, so there's nobody for ${who} to heel for. Add another header or remove ${who}'s heeling entries.`
                    : `${who} is heeling ${times(e.heeling)}, but only ${otherHeaders} other ${otherHeaders === 1 ? 'person is' : 'people are'} heading. A team can only be drawn once, so ${who} can heel ${times(otherHeaders)} at most.`);
            }
        });

        const teamCount = Math.max(headingTotal, heelingTotal);
        const extraSide = headingTotal < heelingTotal ? 'header' : heelingTotal < headingTotal ? 'heeler' : null;
        const extraCount = Math.abs(headingTotal - heelingTotal);

        return { entries: list, errors, headingTotal, heelingTotal, teamCount, extraSide, extraCount };
    }

    /**
     * Pick which ropers on the short side get an extra go. Spreads extras so nobody gets a second
     * extra before everyone eligible has one, and never gives someone more slots than they have
     * distinct partners for.
     */
    function pickExtras(slotCounts, partnerLimit, count, random) {
        const counts = { ...slotCounts };
        const given = {};
        const extras = [];
        while (extras.length < count) {
            const eligible = Object.keys(counts).map(Number).filter(id => counts[id] < partnerLimit[id]);
            if (eligible.length === 0) return null; // nobody can take another go without repeating a team
            const fewest = Math.min(...eligible.map(id => given[id] || 0));
            const pool = eligible.filter(id => (given[id] || 0) === fewest);
            const id = pool[Math.floor(random() * pool.length)];
            counts[id]++;
            given[id] = (given[id] || 0) + 1;
            extras.push(id);
        }
        return extras;
    }

    /**
     * Draw teams.
     * @returns {{teams: {headerId:number, heelerId:number, extra: null|{side:'header'|'heeler', roperId:number}}[], error: string|null}}
     */
    function drawTeams(entries, { random = Math.random, attempts = 2000, names = {} } = {}) {
        const check = checkEntries(entries, names);
        if (check.errors.length) return { teams: [], error: check.errors.join(' ') };

        const headCounts = {};
        const heelCounts = {};
        check.entries.forEach(e => {
            if (e.heading) headCounts[e.roperId] = e.heading;
            if (e.heeling) heelCounts[e.roperId] = e.heeling;
        });
        const headerIds = Object.keys(headCounts).map(Number);
        const heelerIds = Object.keys(heelCounts).map(Number);
        const headLimit = {};
        headerIds.forEach(id => { headLimit[id] = heelerIds.filter(h => h !== id).length; });
        const heelLimit = {};
        heelerIds.forEach(id => { heelLimit[id] = headerIds.filter(h => h !== id).length; });

        for (let attempt = 0; attempt < attempts; attempt++) {
            // Slots: one per entry, plus extras on the short side.
            const headSlots = [];
            const heelSlots = [];
            Object.entries(headCounts).forEach(([id, n]) => { for (let i = 0; i < n; i++) headSlots.push({ roperId: +id, extra: false }); });
            Object.entries(heelCounts).forEach(([id, n]) => { for (let i = 0; i < n; i++) heelSlots.push({ roperId: +id, extra: false }); });

            if (check.extraSide === 'header') {
                const extras = pickExtras(headCounts, headLimit, check.extraCount, random);
                if (!extras) break;
                extras.forEach(id => headSlots.push({ roperId: id, extra: true }));
            } else if (check.extraSide === 'heeler') {
                const extras = pickExtras(heelCounts, heelLimit, check.extraCount, random);
                if (!extras) break;
                extras.forEach(id => heelSlots.push({ roperId: id, extra: true }));
            }

            // Most-constrained headers first (the ones with the most slots), random within that.
            const slotsPerHeader = {};
            headSlots.forEach(s => { slotsPerHeader[s.roperId] = (slotsPerHeader[s.roperId] || 0) + 1; });
            const orderedHeads = shuffle(headSlots, random).sort((a, b) => slotsPerHeader[b.roperId] - slotsPerHeader[a.roperId]);

            let remaining = shuffle(heelSlots, random);
            const used = new Set();
            const teams = [];
            let failed = false;

            for (const head of orderedHeads) {
                const options = remaining.filter(h => h.roperId !== head.roperId && !used.has(`${head.roperId}-${h.roperId}`));
                if (options.length === 0) { failed = true; break; }
                const pick = options[Math.floor(random() * options.length)];
                remaining.splice(remaining.indexOf(pick), 1);
                used.add(`${head.roperId}-${pick.roperId}`);
                const extra = head.extra ? { side: 'header', roperId: head.roperId }
                    : pick.extra ? { side: 'heeler', roperId: pick.roperId } : null;
                teams.push({ headerId: head.roperId, heelerId: pick.roperId, extra });
            }

            if (!failed) return { teams: orderTeams(teams, random), error: null };
        }

        return {
            teams: [],
            error: 'Could not make a draw where nobody ropes with themselves and no team repeats. Try spreading entries across more ropers.'
        };
    }

    /** Count back-to-back runs that share a roper (they'd have no time to get ready). */
    function backToBackCount(teams) {
        let n = 0;
        for (let i = 1; i < teams.length; i++) {
            const a = teams[i - 1];
            const b = teams[i];
            const aIds = [a.headerId, a.heelerId];
            if (aIds.includes(b.headerId) || aIds.includes(b.heelerId)) n++;
        }
        return n;
    }

    /** Runs wanted between two goes by the same roper in the Round 1 order. */
    const MIN_RUNS_BETWEEN = 5;

    /**
     * How tightly ropers are packed in a run order: counts[g] is how many times a roper has only
     * g runs between two of their goes, for g below MIN_RUNS_BETWEEN. All zeros means every roper
     * gets at least MIN_RUNS_BETWEEN runs between goes.
     */
    function spacingProfile(teams, minBetween = MIN_RUNS_BETWEEN) {
        const counts = new Array(minBetween).fill(0);
        const last = {};
        teams.forEach((t, i) => {
            [t.headerId, t.heelerId].forEach(id => {
                if (id in last) {
                    const between = i - last[id] - 1;
                    if (between < minBetween) counts[between]++;
                }
                last[id] = i;
            });
        });
        return counts;
    }

    /** Fewest runs between two goes by the same roper (Infinity when nobody ropes twice). */
    function minRunsBetween(teams) {
        let min = Infinity;
        const last = {};
        teams.forEach((t, i) => {
            [t.headerId, t.heelerId].forEach(id => {
                if (id in last) min = Math.min(min, i - last[id] - 1);
                last[id] = i;
            });
        });
        return min;
    }

    /** Compare two spacing profiles: fewer back-to-back runs first, then fewer 1-apart, and so on. */
    function compareSpacing(a, b) {
        for (let g = 0; g < a.length; g++) if (a[g] !== b[g]) return a[g] - b[g];
        return 0;
    }
    const isSpacedOut = profile => profile.every(n => n === 0);

    /** One random greedy pass: each slot takes the team whose ropers have waited longest. */
    function greedyOrder(teams, random, minBetween) {
        const remaining = shuffle(teams, random);
        const left = {};
        remaining.forEach(t => { left[t.headerId] = (left[t.headerId] || 0) + 1; left[t.heelerId] = (left[t.heelerId] || 0) + 1; });
        const last = {};
        const order = [];
        while (remaining.length) {
            const i = order.length;
            let bestIdx = 0;
            let bestWait = -1;
            let bestBusy = -1;
            remaining.forEach((t, idx) => {
                const wait = Math.min(
                    t.headerId in last ? i - last[t.headerId] - 1 : minBetween,
                    t.heelerId in last ? i - last[t.heelerId] - 1 : minBetween,
                    minBetween
                );
                // Ropers with the most goes left go first, so they aren't bunched at the end
                const busy = left[t.headerId] + left[t.heelerId];
                if (wait > bestWait || (wait === bestWait && busy > bestBusy)) {
                    bestIdx = idx; bestWait = wait; bestBusy = busy;
                }
            });
            const [team] = remaining.splice(bestIdx, 1);
            last[team.headerId] = i;
            last[team.heelerId] = i;
            left[team.headerId]--;
            left[team.heelerId]--;
            order.push(team);
        }
        return order;
    }

    /** Swap pairs of runs while it spreads ropers out further. */
    function improveBySwaps(order, minBetween, maxPasses = 20) {
        let best = order.slice();
        let bestProfile = spacingProfile(best, minBetween);
        for (let pass = 0; pass < maxPasses && !isSpacedOut(bestProfile); pass++) {
            let improved = false;
            for (let i = 0; i < best.length - 1; i++) {
                for (let j = i + 1; j < best.length; j++) {
                    const candidate = best.slice();
                    [candidate[i], candidate[j]] = [candidate[j], candidate[i]];
                    const profile = spacingProfile(candidate, minBetween);
                    if (compareSpacing(profile, bestProfile) < 0) {
                        best = candidate; bestProfile = profile; improved = true;
                    }
                }
            }
            if (!improved) break;
        }
        return best;
    }

    /** How far an order falls short of `target` runs between goes (0 = every roper is spaced out). */
    function shortfall(order, target) {
        let cost = 0;
        const last = {};
        order.forEach((t, i) => {
            [t.headerId, t.heelerId].forEach(id => {
                if (id in last) {
                    const between = i - last[id] - 1;
                    if (between < target) cost += (target - between) * (target - between);
                }
                last[id] = i;
            });
        });
        return cost;
    }

    /** Positions of runs that sit too close to another go by one of their ropers. */
    function crowdedRuns(order, target) {
        const crowded = new Set();
        const last = {};
        order.forEach((t, i) => {
            [t.headerId, t.heelerId].forEach(id => {
                if (id in last && i - last[id] - 1 < target) { crowded.add(i); crowded.add(last[id]); }
                last[id] = i;
            });
        });
        return [...crowded];
    }

    /**
     * Start from a random order and only move runs that are too close together, so the order stays
     * as random as it can. Returns null if `target` runs between goes wasn't reached.
     */
    function spreadOut(start, target, random, maxSteps) {
        const order = start.slice();
        let cost = shortfall(order, target);
        for (let step = 0; step < maxSteps && cost > 0; step++) {
            const crowded = crowdedRuns(order, target);
            const i = crowded[Math.floor(random() * crowded.length)];
            let moved = false;
            for (const j of shuffle([...Array(order.length).keys()], random)) {
                if (j === i) continue;
                [order[i], order[j]] = [order[j], order[i]];
                const c = shortfall(order, target);
                if (c < cost) { cost = c; moved = true; break; }
                [order[i], order[j]] = [order[j], order[i]];
            }
            if (!moved) {
                // Stuck: make a random swap and keep going
                const j = Math.floor(random() * order.length);
                [order[i], order[j]] = [order[j], order[i]];
                cost = shortfall(order, target);
            }
        }
        return cost === 0 ? order : null;
    }

    /**
     * Random Round 1 run order. Five runs between a roper's goes is a target, not a hard line:
     * - Big fields get at least MIN_RUNS_BETWEEN runs between goes.
     * - Smaller fields aim for one less than the tightest possible spacing. Squeezing out the very
     *   last run of spacing forces ropers into a fixed rotation (A B C D A B C D...), so the slack
     *   keeps the order random.
     * - Nobody ropes back to back unless the field leaves no other way.
     */
    function orderTeams(teams, random = Math.random, tries = 150, minBetween = MIN_RUNS_BETWEEN) {
        if (teams.length < 2) return teams.slice();

        // Most spacing this field allows
        let best = null;
        let bestProfile = null;
        for (let t = 0; t < tries; t++) {
            const candidate = greedyOrder(teams, random, minBetween + 1);
            const profile = spacingProfile(candidate, minBetween + 1);
            if (!best || compareSpacing(profile, bestProfile) < 0) { best = candidate; bestProfile = profile; }
            if (isSpacedOut(bestProfile)) break;
        }
        if (!isSpacedOut(bestProfile)) best = improveBySwaps(best, minBetween + 1);
        const most = Math.min(minRunsBetween(best), minBetween + 1);

        // Aim for the target with a run of slack; never lower than 1 (no back to back) if possible
        const goal = Math.max(Math.min(minBetween, most - 1), Math.min(most, 1));
        const maxSteps = 40 * teams.length;
        for (let target = goal; target >= 1; target--) {
            for (let attempt = 0; attempt < 4; attempt++) {
                const order = spreadOut(shuffle(teams, random), target, random, maxSteps);
                if (order) return order;
            }
        }
        return best;
    }

    /** A run counts as a catch when it's recorded with a time. */
    function isCatch(run) {
        return !!run && run.completed && !run.noTime && typeof run.time === 'number';
    }

    /**
     * Per-team results across rounds, ranked.
     * Teams are grouped by how many rounds they caught (3, then 2, then 1, then 0) and ranked by
     * total time within each group. Equal totals share a place.
     * @param {{id:number}[]} teams
     * @param {{teamId:number, round:number, completed:boolean, noTime:boolean, time:number|null}[]} runs
     */
    function standings(teams, runs) {
        const byTeam = {};
        runs.forEach(r => { (byTeam[r.teamId] = byTeam[r.teamId] || {})[r.round] = r; });

        const rows = teams.map(team => {
            const rounds = byTeam[team.id] || {};
            let catches = 0;
            let total = 0;
            for (let round = 1; round <= ROUNDS; round++) {
                if (!isCatch(rounds[round])) break;
                catches++;
                total += rounds[round].time;
            }
            let status;
            const next = rounds[catches + 1];
            if (catches === ROUNDS) status = 'caught all 3';
            else if (next && next.completed && next.noTime) status = `out in ${ROUND_NAMES[catches + 1]}`;
            else if (next && !next.completed) status = `roping ${ROUND_NAMES[catches + 1]}`;
            else if (catches > 0) status = `waiting for ${ROUND_NAMES[catches + 1]}`;
            else status = 'not roped yet';
            return { team, rounds, catches, total: Math.round(total * 100) / 100, status };
        });

        rows.sort((a, b) => (b.catches - a.catches) || (a.total - b.total) || (a.team.drawOrder || 0) - (b.team.drawOrder || 0));

        rows.forEach((row, i) => {
            const prev = rows[i - 1];
            if (row.catches === 0) { row.place = null; return; }
            if (prev && prev.catches === row.catches && prev.total === row.total) row.place = prev.place;
            else row.place = i + 1;
        });
        return rows;
    }

    /**
     * Teams that qualify for a round: everyone for round 1; for later rounds, teams that caught in
     * every earlier round. Round 2 keeps the round 1 order. The short go ropes in reverse order of
     * the standings (slowest total first, leader last).
     */
    function qualifiersFor(round, teams, runs) {
        if (round === 1) return [...teams].sort((a, b) => a.drawOrder - b.drawOrder);
        const rows = standings(teams, runs).filter(r => r.catches >= round - 1);
        if (round === 2) return rows.map(r => r.team).sort((a, b) => a.drawOrder - b.drawOrder);
        return rows
            .sort((a, b) => (b.total - a.total) || (b.team.drawOrder - a.team.drawOrder))
            .map(r => r.team);
    }

    /**
     * Short go picture: who's leading on 3, and what each team still to rope needs to win.
     * beat = the short go time that ties the leader; anything faster wins outright.
     * @returns {{leader: {teams: Object[], total: number}|null, needs: Object<number, {onTwo:number, beat:number|null, canWin:boolean}>}}
     */
    function shortGoPicture(teams, runs) {
        const rows = standings(teams, runs);
        const finished = rows.filter(r => r.catches === ROUNDS);
        let leader = null;
        if (finished.length) {
            const total = Math.min(...finished.map(r => r.total));
            leader = { total, teams: finished.filter(r => r.total === total).map(r => r.team) };
        }
        const needs = {};
        rows.forEach(r => {
            const sg = r.rounds[ROUNDS];
            if (r.catches !== ROUNDS - 1 || !sg || sg.completed) return;
            const beat = leader ? Math.round((leader.total - r.total) * 100) / 100 : null;
            needs[r.team.id] = { onTwo: r.total, beat, canWin: beat === null || beat > 0 };
        });
        return { leader, needs };
    }

    const TOP_PLACES = 10;

    /** Teams placed 10th or better. A tie for 10th keeps every tied team. */
    function topPlaces(rows, places = TOP_PLACES) {
        return rows.filter(r => r.place !== null && r.place <= places);
    }

    window.goatDraw = {
        TOP_PLACES,
        topPlaces,
        shortGoPicture,
        MAX_ENTRIES,
        ROUNDS,
        ROUND_NAMES,
        checkEntries,
        drawTeams,
        orderTeams,
        backToBackCount,
        spacingProfile,
        minRunsBetween,
        MIN_RUNS_BETWEEN,
        isCatch,
        standings,
        qualifiersFor,
        shuffle
    };
})();
