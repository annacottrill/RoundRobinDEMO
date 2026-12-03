/**
 * View Results page
 *
 * Event summary and status (preliminary / ready to finalize / final), Header and Heeler
 * rankings, collapsible Individual Run Details, and CSV export.
 *
 * Scoring and ranking calculations come from dbHelpers.getRoperStatistics (unchanged).
 * Shared placement for ties is calculated once, by rankStandings(), and used by both the
 * on-screen tables and the CSV export so they always agree.
 */

const escResults = (text) => app.escapeHtml(text);

// Everything loaded for the selected event (one database read per display)
let resultsState = null;

/**
 * Build a config object that drives results rendering based on the event's scoring type.
 * Centralises column labels, value getters, and formatters so the rest of this file can
 * stay agnostic of whether scoring is by time or points.
 */
function buildScoringConfig(event) {
    const isPoints = !!(event && event.scoringType === 'points');
    const fmtPoints = (v) => (v == null) ? '—' : (Number.isInteger(v) ? `${v}` : v.toFixed(2));
    const fmtAvgPoints = (v) => (v == null) ? '—' : (Number.isInteger(v) ? `${v}` : v.toFixed(1));
    const fmtTime = (v) => (v == null) ? '—' : `${app.formatTime(v)}s`;
    return {
        isPoints,
        isSeparate: isPoints && event.pointsTracking === 'separate',
        labels: {
            success: isPoints ? 'Scored' : 'Catches',
            fail: isPoints ? 'NS' : 'NT',
            failLong: isPoints ? 'No Score' : 'No Time',
            total: isPoints ? 'Total Pts' : 'Total',
            avg: isPoints ? 'Avg Pts' : 'Avg',
            best: isPoints ? 'Best Pts' : 'Best',
            totalLong: isPoints ? 'Total Points' : 'Total Time',
            avgLong: isPoints ? 'Average Points' : 'Average Time'
        },
        getTotal: (s) => isPoints ? s.totalPoints : s.totalTime,
        getAvg: (s) => isPoints ? s.avgPoints : s.avgTime,
        getBest: (s) => isPoints ? s.bestPoints : s.bestTime,
        formatTotal: isPoints ? fmtPoints : fmtTime,
        formatAvg: isPoints ? fmtAvgPoints : fmtTime,
        formatBest: isPoints ? fmtPoints : fmtTime,
        formatRunValue: isPoints ? fmtPoints : fmtTime
    };
}

/**
 * Shared placement ("1, 2, 3, 3, 3, 6") for an already-sorted standings list.
 * Two ropers share a place when they have the same number of catches/scored runs and the same
 * average (within 0.001). No other statistic breaks ties. Used by the tables AND the CSV.
 * @param {Array} standings - sorted output of getRoperStatistics (headers or heelers)
 * @param {Object} cfg - buildScoringConfig(event)
 * @returns {number[]} rank for each entry, same order
 */
function rankStandings(standings, cfg) {
    const ranks = [];
    standings.forEach((roper, index) => {
        const prev = standings[index - 1];
        const tied = prev && prev.catches === roper.catches && Math.abs(cfg.getAvg(prev) - cfg.getAvg(roper)) < 0.001;
        ranks.push(tied ? ranks[index - 1] : index + 1);
    });
    return ranks;
}

/** A ranked roper is in a money position when places are configured, their place is within them and they have a result. */
function isMoneyPosition(event, rank, roper) {
    return !!(event.placesToPay && rank <= event.placesToPay && roper.catches > 0);
}

// ==================== PAGE & EVENT LOADING ====================

/**
 * Load the results page (all events, active and completed).
 */
async function loadResultsPage() {
    try {
        const select = document.getElementById('results-event-select');
        select.value = '';
        resultsState = null;
        document.getElementById('results-section').classList.add('hidden');
        setResultsSummary(null);

        const events = await dbHelpers.getAllEvents();

        // Keep the default option
        select.innerHTML = '<option value="">Choose an event...</option>';
        document.getElementById('results-no-events').classList.toggle('hidden', events.length > 0);
        document.getElementById('results-choose-event').classList.toggle('hidden', events.length === 0);

        if (events.length === 0) {
            select.innerHTML += '<option value="" disabled>No events available</option>';
            return;
        }

        events.forEach(event => {
            const option = document.createElement('option');
            option.value = event.id;
            option.textContent = `${event.name} - ${app.formatDate(event.date)}${event.status === 'completed' ? ' (Completed)' : ''}`;
            select.appendChild(option);
        });

        // Pre-select an event if another page sent us here for one (View Results, Home recent events)
        app.applyPendingSelection('results-event-select');
    } catch (error) {
        console.error('Error loading results page:', error);
        app.showNotification('Error loading page', 'error');
    }
}

/**
 * Handle event selection change
 */
async function handleResultsEventChange(e) {
    const eventId = parseInt(e.target.value);

    if (!eventId) {
        resultsState = null;
        document.getElementById('results-section').classList.add('hidden');
        document.getElementById('results-choose-event').classList.remove('hidden');
        setResultsSummary(null);
        return;
    }

    await displayResults(eventId);
}

/**
 * Scoring type, paying positions and status shown next to the event selector.
 * @param {Object|null} event
 */
function setResultsSummary(event) {
    const el = document.getElementById('results-event-summary');
    if (!event) {
        el.classList.add('hidden');
        el.innerHTML = '';
        return;
    }
    const scoring = event.scoringType !== 'points' ? 'Time'
        : (event.pointsTracking === 'separate' ? 'Points · Separate' : 'Points · Together');
    const places = event.placesToPay > 0
        ? `<span class="inline-flex items-center gap-1.5 text-gray-700">${moneyIcon('w-4 h-4')}Paying top ${event.placesToPay} ${event.placesToPay === 1 ? 'place' : 'places'}</span>`
        : '';
    const status = event.status === 'completed'
        ? '<span class="rr-badge rr-badge-completed">Completed</span>'
        : '<span class="rr-badge bg-white text-brand-petrol ring-1 ring-inset ring-brand-border">Active</span>';
    el.innerHTML = `
        <span class="sr-only">Scoring:</span><span class="rr-badge rr-badge-active text-sm">${scoring}</span>
        ${places}
        ${status}`;
    el.classList.remove('hidden');
}

/** Small ribbon icon marking money positions (paired with text or an accessible label). */
function moneyIcon(sizeClass, label) {
    const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
    return `<svg class="${sizeClass} text-brand-copper shrink-0" viewBox="0 0 20 20" fill="currentColor" ${a11y}><path d="M10 1a5 5 0 00-3.47 8.6L5 18l5-2.5L15 18l-1.53-8.4A5 5 0 0010 1zm0 2.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5z"/></svg>`;
}

// ==================== DISPLAY ====================

/**
 * Display results for an event
 * @param {number} eventId - Event ID
 */
async function displayResults(eventId) {
    try {
        // One read of the event and its runs; the standings reuse them
        const event = await dbHelpers.getEvent(eventId);
        const runs = await dbHelpers.getRunsWithRopers(eventId);
        const stats = await dbHelpers.getRoperStatistics(eventId, { event, runs });
        const cfg = buildScoringConfig(event);

        resultsState = {
            eventId, event, runs, stats, cfg,
            headerRanks: rankStandings(stats.headers, cfg),
            heelerRanks: rankStandings(stats.heelers, cfg),
            detailsRendered: new Set()
        };

        setResultsSummary(event);
        document.getElementById('results-choose-event').classList.add('hidden');

        const container = document.getElementById('results-container');
        const recorded = runs.filter(r => r.completed).length;   // NT and NS count as recorded
        const html = [
            renderStatusCard(),
            recorded === 0
                ? `<div class="rr-card"><div class="rr-empty-state">
                       <h3 class="text-lg font-bold text-brand-petrol">No completed runs yet.</h3>
                       <p class="text-gray-600 mt-1">Standings will appear here as runs are recorded.</p>
                   </div></div>`
                : renderStandingsCard('header') + renderStandingsCard('heeler') + renderRunDetailsSection()
        ].join('');

        container.innerHTML = html;
        document.getElementById('results-section').classList.remove('hidden');
    } catch (error) {
        console.error('Error displaying results:', error);
        app.showNotification('Error loading results', 'error');
    }
}

/**
 * Status, recording progress and actions:
 *  - Active with runs outstanding: Preliminary Results, progress, reruns, Record Runs
 *  - Active with every run recorded: ready to finalize, Mark as Completed
 *  - Completed: Final Results, Reactivate Event
 * Export CSV is available in every state.
 */
function renderStatusCard() {
    const { event, runs, eventId, cfg } = resultsState;
    const total = runs.length;
    const recorded = runs.filter(r => r.completed).length;
    const reruns = runs.filter(r => !r.completed && r.isRerun).length;
    const pct = total > 0 ? Math.round((recorded / total) * 100) : 0;
    const isCompleted = event.status === 'completed';
    const allRecorded = total > 0 && recorded === total;
    const result = cfg.isPoints ? 'scores' : 'times';

    const exportBtn = `
        <button type="button" onclick="exportResultsToCSV(${eventId})" class="rr-btn rr-btn-sm rr-btn-outline" aria-label="Export Results to CSV">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
            Export CSV
        </button>`;

    let label, detail, actions;
    const outstanding = total - recorded;
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    if (isCompleted && outstanding > 0) {
        // Completed before every run was recorded: say so, and keep the recorded-vs-total count
        label = `<span class="rr-badge rr-badge-completed text-sm">Final Results</span>
                 <span class="rr-badge bg-amber-100 text-amber-900 text-sm ml-1">Completed early</span>`;
        detail = `<p class="font-semibold text-brand-petrol tabular-nums">Event completed with outstanding runs · ${recorded} of ${total} runs recorded</p>
                  <p class="text-sm text-gray-600">${plural(outstanding, 'run was', 'runs were')} not recorded${reruns ? `, including ${plural(reruns, 'pending rerun', 'pending reruns')}` : ''}. Results use only the recorded runs; reactivate the event to record the rest.</p>`;
        actions = `<button type="button" onclick="markEventActive(${eventId})" class="rr-btn rr-btn-sm rr-btn-outline">Reactivate Event</button>`;
    } else if (isCompleted) {
        label = '<span class="rr-badge rr-badge-completed text-sm">Final Results</span>';
        detail = `<p class="font-semibold text-brand-petrol">Event completed</p>
                  <p class="text-sm text-gray-600">${recorded} of ${total} runs recorded. Results are final; reactivate the event to make changes.</p>`;
        actions = `<button type="button" onclick="markEventActive(${eventId})" class="rr-btn rr-btn-sm rr-btn-outline">Reactivate Event</button>`;
    } else if (allRecorded) {
        label = '<span class="rr-badge rr-badge-active text-sm">Ready to Finalize</span>';
        detail = `<p class="font-semibold text-brand-petrol">All ${result} recorded!</p>
                  <p class="text-sm text-gray-600">All ${total} runs have been recorded. You can still make corrections before completing the event.</p>`;
        actions = `
            <button type="button" onclick="goToRecordTimes(${eventId})" class="rr-btn rr-btn-sm rr-btn-quiet">Record Runs</button>
            <button type="button" onclick="markEventCompleted(${eventId})" class="rr-btn rr-btn-sm rr-btn-primary">Mark as Completed</button>`;
    } else {
        label = '<span class="rr-badge bg-amber-100 text-amber-900 text-sm">Preliminary Results</span>';
        detail = `
            <p class="font-semibold text-brand-petrol tabular-nums">${recorded} of ${total} runs recorded
                ${reruns ? `<span class="rr-flag rr-flag-rerun ml-1 align-middle">${reruns} ${reruns === 1 ? 'rerun' : 'reruns'} pending</span>` : ''}</p>
            <div class="mt-1.5 flex items-center gap-3 max-w-md">
                <div class="flex-1 h-2 rounded-full bg-brand-pale overflow-hidden" aria-hidden="true">
                    <div class="h-full rounded-full bg-brand-teal" style="width: ${pct}%"></div>
                </div>
                <span class="text-sm text-gray-600 tabular-nums">${pct}%</span>
            </div>
            <p class="text-sm text-gray-600 mt-1">Standings reflect the runs recorded so far and will change as the event continues.</p>`;
        // Early completion is allowed (weather, cattle, injuries); it asks with a stronger warning
        actions = `<button type="button" onclick="goToRecordTimes(${eventId})" class="rr-btn rr-btn-sm rr-btn-primary">Record Runs
                       <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 12h14M13 6l6 6-6 6"></path></svg></button>
                   <button type="button" onclick="markEventCompleted(${eventId})" class="rr-btn rr-btn-sm rr-btn-quiet">Mark as Completed</button>`;
    }

    return `
        <div id="results-status" class="rr-card !p-4" data-state="${isCompleted ? 'completed' : allRecorded ? 'ready' : 'preliminary'}"${isCompleted && outstanding > 0 ? ' data-early="true"' : ''}>
            <div class="flex flex-col md:flex-row md:items-center gap-3 md:gap-4">
                <div class="flex-1 min-w-0">
                    <div class="mb-1">${label}</div>
                    ${detail}
                </div>
                <div class="flex flex-wrap gap-2 shrink-0">${actions}${exportBtn}</div>
            </div>
        </div>`;
}

/**
 * Header or Heeler Rankings table.
 * @param {'header'|'heeler'} role
 */
function renderStandingsCard(role) {
    const { event, stats, cfg } = resultsState;
    const list = role === 'header' ? stats.headers : stats.heelers;
    const ranks = role === 'header' ? resultsState.headerRanks : resultsState.heelerRanks;
    const title = role === 'header' ? 'Header Rankings' : 'Heeler Rankings';
    const preliminary = event.status !== 'completed' && resultsState.runs.some(r => !r.completed);
    const anyMoney = list.some((roper, i) => isMoneyPosition(event, ranks[i], roper));

    const rows = list.map((roper, index) => {
        const rank = ranks[index];
        const money = isMoneyPosition(event, rank, roper);
        const has = roper.catches > 0;
        return `
            <tr${money ? ' class="rr-money" data-money="true"' : ''}>
                <td class="rr-rank"><span class="rr-ribbon-slot">${money ? moneyIcon('w-3.5 h-3.5', 'Money position') : ''}</span>${rank}</td>
                <td class="rr-name"><button type="button" class="rr-name-link" onclick="openRunDetails('${role}', ${roper.id})"
                        aria-controls="details-${role}-${roper.id}" aria-label="${escResults(roper.name)}: show individual runs">${escResults(roper.name)}</button></td>
                <td class="rr-num">${roper.totalRuns}</td>
                <td class="rr-num font-semibold text-brand-petrol">${roper.catches}</td>
                <td class="rr-num ${roper.noTimes > 0 ? 'text-red-700' : 'text-gray-500'}">${roper.noTimes}</td>
                <td class="rr-num">${has ? cfg.formatTotal(cfg.getTotal(roper)) : '—'}</td>
                <td class="rr-num font-semibold text-brand-petrol">${has ? cfg.formatAvg(cfg.getAvg(roper)) : '—'}</td>
                <td class="rr-num">${cfg.getBest(roper) != null ? cfg.formatBest(cfg.getBest(roper)) : '—'}</td>
            </tr>`;
    }).join('');

    const legend = event.placesToPay > 0 ? `
        <p class="flex items-start gap-1.5 min-w-0 basis-full sm:basis-auto text-xs sm:text-sm text-gray-600">
            ${moneyIcon('w-4 h-4 mt-0.5')}
            <span>Highlighted rows with this ribbon are money positions (top ${event.placesToPay}).${preliminary ? ' Based on current standings and subject to change.' : ''}${anyMoney ? '' : ' None yet.'}</span>
        </p>` : '';

    return `
        <div class="rr-card !p-4 sm:!p-5" aria-labelledby="rankings-${role}-heading">
            <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-3">
                <h2 id="rankings-${role}-heading" class="rr-card-title flex items-center gap-2 ${role === 'header' ? '!text-brand-petrol' : '!text-green-800'}">
                    <span class="inline-block w-2.5 h-2.5 rounded-full ${role === 'header' ? 'bg-brand-petrol' : 'bg-green-700'}" aria-hidden="true"></span>
                    ${title}
                </h2>
                ${legend}
            </div>
            <div class="overflow-x-auto border border-brand-border rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal" tabindex="0" role="region" aria-label="${title} table">
                <table class="rr-table rr-standings">
                    <colgroup>
                        <col class="w-16"><col class="w-28 sm:w-[30%]">
                        <col class="w-16"><col class="w-[4.5rem]"><col class="w-14"><col class="w-24"><col class="w-24"><col class="w-24">
                    </colgroup>
                    <thead>
                        <tr>
                            <th scope="col" class="rr-rank"><span class="rr-ribbon-slot"></span>Rank</th>
                            <th scope="col" class="rr-name">Name</th>
                            <th scope="col" class="rr-num">Runs</th>
                            <th scope="col" class="rr-num">${cfg.labels.success}</th>
                            <th scope="col" class="rr-num">${cfg.labels.fail}</th>
                            <th scope="col" class="rr-num">${cfg.labels.total}</th>
                            <th scope="col" class="rr-num">${cfg.labels.avg}</th>
                            <th scope="col" class="rr-num">${cfg.labels.best}</th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        </div>`;
}

// ==================== INDIVIDUAL RUN DETAILS ====================

/**
 * Each roper's runs in draw order, for one role. Pending runs are included as pending
 * (never as NT/NS). Values come straight from the stored runs.
 * @returns {Map<number, Array>} roperId -> [{ number, partner, status, value }]
 */
function runsByRoper(role) {
    const { runs, cfg } = resultsState;
    const byRoper = new Map();
    runs.forEach((run, index) => {
        const roperId = role === 'header' ? run.headerId : run.heelerId;
        let value = null;
        let status;
        if (!run.completed) {
            status = run.isRerun ? 'rerun' : 'pending';
        } else if (cfg.isPoints) {
            value = cfg.isSeparate ? (role === 'header' ? run.headerPoints : run.heelerPoints) : run.points;
            status = value !== null && value !== undefined ? 'scored' : 'failed';
        } else {
            value = run.time;
            status = run.time !== null && run.time < 999999 ? 'scored' : 'failed';
        }
        if (!byRoper.has(roperId)) byRoper.set(roperId, []);
        byRoper.get(roperId).push({
            number: index + 1,
            partner: role === 'header' ? run.heelerName : run.headerName,
            status,
            value
        });
    });
    return byRoper;
}

/** Collapsible roper cards for Headers and Heelers (bodies are built when first opened). */
function renderRunDetailsSection() {
    const { stats } = resultsState;
    const column = (role, list, ranks, title) => `
        <div class="min-w-0">
            <h3 class="text-sm font-bold uppercase tracking-wider mb-2 flex items-center gap-2 ${role === 'header' ? 'text-brand-petrol' : 'text-green-800'}">
                <span class="inline-block w-2.5 h-2.5 rounded-full ${role === 'header' ? 'bg-brand-petrol' : 'bg-green-700'}" aria-hidden="true"></span>${title}
            </h3>
            <div class="space-y-2">
                ${list.map((roper, i) => `
                    <div id="details-${role}-${roper.id}" class="rr-detail" data-role="${role}" data-roper-id="${roper.id}">
                        <h4>
                            <button type="button" class="rr-detail-toggle" aria-expanded="false" aria-controls="details-${role}-${roper.id}-body"
                                    onclick="toggleRunDetails('${role}', ${roper.id})">
                                <span class="rr-detail-rank" aria-hidden="true">${ranks[i]}</span>
                                <span class="flex-1 min-w-0 text-left">
                                    <span class="block font-semibold text-brand-petrol break-words">${escResults(roper.name)}</span>
                                    <span class="block text-xs text-gray-600">${detailSummary(roper)}</span>
                                </span>
                                <svg class="rr-chevron w-5 h-5 text-gray-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                            </button>
                        </h4>
                        <div id="details-${role}-${roper.id}-body" class="rr-detail-body" hidden></div>
                    </div>`).join('')}
            </div>
        </div>`;

    return `
        <div class="rr-card !p-4 sm:!p-5" aria-labelledby="run-details-heading">
            <h2 id="run-details-heading" class="rr-card-title mb-1">Individual Run Details</h2>
            <p class="text-sm text-gray-600 mb-4">Open a roper to see each run, their partner and result. Several can be open at once.</p>
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                ${column('header', stats.headers, resultsState.headerRanks, 'Headers')}
                ${column('heeler', stats.heelers, resultsState.heelerRanks, 'Heelers')}
            </div>
        </div>`;
}

/** One-line summary on a collapsed card, e.g. "4 catches · avg 6.50s". */
function detailSummary(roper) {
    const { cfg } = resultsState;
    const n = roper.catches;
    const what = cfg.isPoints ? `${n} scored` : `${n} ${n === 1 ? 'catch' : 'catches'}`;
    return `${what} · ${cfg.labels.fail} ${roper.noTimes} · ${cfg.labels.avg.toLowerCase()} ${n > 0 ? cfg.formatAvg(cfg.getAvg(roper)) : '—'}`;
}

/** Body of an opened card: every run in draw order plus the existing summary statistics. */
function renderRunDetailsBody(role, roperId) {
    const { stats, cfg } = resultsState;
    const roper = (role === 'header' ? stats.headers : stats.heelers).find(r => r.id === roperId);
    const runs = runsByRoper(role).get(roperId) || [];
    const result = (run) => {
        if (run.status === 'scored') return `<span class="font-semibold text-green-800 tabular-nums">${cfg.formatRunValue(run.value)}</span>`;
        if (run.status === 'failed') return `<span class="font-semibold text-red-700">${cfg.labels.fail}</span><span class="sr-only"> (${cfg.labels.failLong})</span>`;
        if (run.status === 'rerun') return `<span class="rr-flag rr-flag-rerun">Rerun pending</span>`;
        return `<span class="rr-flag bg-gray-100 text-gray-700">Pending</span>`;
    };
    const has = roper.catches > 0;
    return `
        <ul class="divide-y divide-brand-border text-sm">
            ${runs.map(run => `
                <li class="flex items-center justify-between gap-3 py-1.5">
                    <span class="min-w-0 text-gray-700"><span class="text-gray-500 tabular-nums mr-1.5">#${run.number}</span>w/ ${escResults(run.partner)}</span>
                    ${result(run)}
                </li>`).join('')}
        </ul>
        <dl class="mt-2 pt-2 border-t border-brand-border grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-sm">
            <dt class="text-gray-600">${cfg.labels.success} / ${cfg.labels.fail}</dt><dd class="text-right font-semibold tabular-nums">${roper.catches} / ${roper.noTimes}</dd>
            <dt class="text-gray-600">${cfg.labels.totalLong}</dt><dd class="text-right font-semibold tabular-nums">${has ? cfg.formatTotal(cfg.getTotal(roper)) : '—'}</dd>
            <dt class="text-gray-600">${cfg.labels.avgLong}</dt><dd class="text-right font-semibold tabular-nums">${has ? cfg.formatAvg(cfg.getAvg(roper)) : '—'}</dd>
        </dl>`;
}

/**
 * Open or close a roper's run details card.
 * @param {'header'|'heeler'} role
 * @param {number} roperId
 * @param {boolean} [forceOpen]
 * @returns {HTMLElement|null} the card
 */
function toggleRunDetails(role, roperId, forceOpen) {
    const card = document.getElementById(`details-${role}-${roperId}`);
    if (!card) return null;
    const button = card.querySelector('.rr-detail-toggle');
    const body = card.querySelector('.rr-detail-body');
    const open = forceOpen === true ? true : button.getAttribute('aria-expanded') !== 'true';
    const key = `${role}-${roperId}`;
    if (open && !resultsState.detailsRendered.has(key)) {
        body.innerHTML = renderRunDetailsBody(role, roperId);
        resultsState.detailsRendered.add(key);
    }
    button.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
    card.dataset.open = String(open);
    return card;
}

/**
 * From a name in the rankings: open that roper's card (by id and role), scroll to it and focus it.
 */
function openRunDetails(role, roperId) {
    const card = toggleRunDetails(role, roperId, true);
    if (!card) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
    card.querySelector('.rr-detail-toggle').focus({ preventScroll: true });
}

// ==================== CSV EXPORT ====================

/**
 * A text field for CSV. Quotes are doubled; fields are quoted when `alwaysQuote` is set or when
 * they contain a comma, quote or line break. Text starting with = + - @ (or a tab/carriage return)
 * gets a leading apostrophe so spreadsheets show it as text instead of running it as a formula.
 * Numbers are never passed through here, so they export unchanged.
 */
function csvText(value, alwaysQuote = false) {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    const needsQuotes = alwaysQuote || /[",\r\n]/.test(text);
    return needsQuotes ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Export results to CSV file (format unchanged; ranks now match the on-screen shared ranks).
 * @param {number} eventId - Event ID
 */
async function exportResultsToCSV(eventId) {
    try {
        const event = await dbHelpers.getEvent(eventId);
        const runs = await dbHelpers.getRunsWithRopers(eventId);
        const stats = await dbHelpers.getRoperStatistics(eventId, { event, runs });
        const cfg = buildScoringConfig(event);
        const isSeparatePoints = cfg.isSeparate;

        const fmtNum = (v) => v == null ? 'N/A' : (Number.isInteger(v) ? `${v}` : v.toFixed(2));

        // Create CSV content
        let csv = '';

        // Event header
        csv += `${csvText(`Event: ${event.name}`)}\n`;
        csv += `Date: ${app.formatDate(event.date)}\n`;
        csv += `Status: ${event.status === 'completed' ? 'Completed' : 'Active'}\n`;
        csv += `Scoring: ${cfg.isPoints ? `Points (${event.pointsTracking || 'together'})` : 'Time'}\n`;
        csv += `\n`;

        // Rankings (same shared ranks as the on-screen tables)
        const rankingHeader = cfg.isPoints
            ? `Rank,Name,Scored,No Score,Total Points,Avg Points,Best Points\n`
            : `Rank,Name,Catches,No Times,Total Time,Avg Time,Best Time\n`;
        const rankingRowsCsv = (list) => {
            const ranks = rankStandings(list, cfg);
            return list.map((roper, index) => [
                ranks[index],
                csvText(roper.name, true),
                roper.catches,
                roper.noTimes,
                roper.catches > 0 ? fmtNum(cfg.getTotal(roper)) : 'N/A',
                roper.catches > 0 ? fmtNum(cfg.getAvg(roper)) : 'N/A',
                fmtNum(cfg.getBest(roper))
            ].join(',') + '\n').join('');
        };

        csv += `HEADER RANKINGS\n`;
        csv += rankingHeader;
        csv += rankingRowsCsv(stats.headers);
        csv += `\n`;

        csv += `HEELER RANKINGS\n`;
        csv += rankingHeader;
        csv += rankingRowsCsv(stats.heelers);
        csv += `\n`;

        // All Runs Detail (draw order)
        csv += `ALL RUNS\n`;
        if (cfg.isPoints && isSeparatePoints) {
            csv += `Team #,Header,Heeler,Header Points,Heeler Points,Status\n`;
        } else if (cfg.isPoints) {
            csv += `Team #,Header,Heeler,Points,Status\n`;
        } else {
            csv += `Team #,Header,Heeler,Time,Status\n`;
        }
        runs.forEach((run, index) => {
            csv += `${index + 1},`;
            csv += `${csvText(run.headerName, true)},`;
            csv += `${csvText(run.heelerName, true)},`;
            if (run.completed) {
                if (cfg.isPoints) {
                    if (isSeparatePoints) {
                        const hHas = run.headerPoints !== null && run.headerPoints !== undefined;
                        const eHas = run.heelerPoints !== null && run.heelerPoints !== undefined;
                        csv += `${hHas ? fmtNum(run.headerPoints) : 'NS'},`;
                        csv += `${eHas ? fmtNum(run.heelerPoints) : 'NS'},`;
                        csv += `${hHas || eHas ? 'Completed' : 'No Score'}\n`;
                    } else {
                        const has = run.points !== null && run.points !== undefined;
                        csv += `${has ? fmtNum(run.points) : 'NS'},`;
                        csv += `${has ? 'Completed' : 'No Score'}\n`;
                    }
                } else {
                    const isCatch = run.time !== null && run.time < 999999;
                    csv += `${isCatch ? run.time.toFixed(2) : 'NT'},`;
                    csv += `${isCatch ? 'Completed' : 'No Time'}\n`;
                }
            } else {
                if (cfg.isPoints && isSeparatePoints) {
                    csv += `N/A,N/A,Pending\n`;
                } else {
                    csv += `N/A,Pending\n`;
                }
            }
        });

        // Create blob and download
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);

        // Generate filename with event name and date
        const filename = `${event.name.replace(/[^a-z0-9]/gi, '_')}_${event.date}_results.csv`;

        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        app.showNotification('Results exported successfully!', 'success');
    } catch (error) {
        console.error('Error exporting results:', error);
        app.showNotification('Error exporting results', 'error');
    }
}

// ==================== COMPLETE / REACTIVATE ====================

/**
 * Mark event as completed. Allowed with runs outstanding ("Complete Event Early?"); the shared
 * app.completeEvent decides which confirmation to show. Same behaviour as Manage Events.
 * @param {number} eventId - Event ID
 */
async function markEventCompleted(eventId) {
    try {
        if (!(await app.completeEvent(eventId))) return;
        await refreshEventOptionLabel(eventId);
        await displayResults(eventId);
    } catch (error) {
        console.error('Error marking event as completed:', error);
        app.showNotification('Error updating event status', 'error');
    }
}

/**
 * Mark event as active (reopen)
 * @param {number} eventId - Event ID
 */
async function markEventActive(eventId) {
    try {
        if (!(await app.reactivateEvent(eventId))) return;
        await refreshEventOptionLabel(eventId);
        await displayResults(eventId);
    } catch (error) {
        console.error('Error reactivating event:', error);
        app.showNotification('Error updating event status', 'error');
    }
}

/** Keep the "(Completed)" suffix in the dropdown in step with the event's status. */
async function refreshEventOptionLabel(eventId) {
    const event = await dbHelpers.getEvent(eventId);
    const option = document.querySelector(`#results-event-select option[value="${eventId}"]`);
    if (event && option) {
        option.textContent = `${event.name} - ${app.formatDate(event.date)}${event.status === 'completed' ? ' (Completed)' : ''}`;
    }
}

/**
 * Navigate to Record Runs page with event pre-selected
 * @param {number} eventId - Event ID to select
 */
function goToRecordTimes(eventId) {
    // Record Runs selects the event once its list has loaded
    app.navigateAndSelect('record', 'record-event-select', eventId);
}

// Export functions to global scope
window.markEventCompleted = markEventCompleted;
window.markEventActive = markEventActive;
window.exportResultsToCSV = exportResultsToCSV;
window.goToRecordTimes = goToRecordTimes;
window.toggleRunDetails = toggleRunDetails;
window.openRunDetails = openRunDetails;

// Set up event listener
document.getElementById('results-event-select').addEventListener('change', handleResultsEventChange);

// Listen for page load events
window.addEventListener('pageload', (e) => {
    if (e.detail.page === 'results') {
        loadResultsPage();
    }
});

console.log('Results page script loaded');
