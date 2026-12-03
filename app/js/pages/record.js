/**
 * Record Runs page
 *
 * Shows every run of the selected event in draw order and records results for
 * Time, Points (Together) and Points (Separate) events.
 *
 * Rendering model: after the first full render, only cards whose data changed are
 * redrawn (see refreshRuns). "Up next" and "Unsaved" are toggled on existing cards,
 * so typing, focus and unsaved entries on other cards are never disturbed.
 *
 * Scoring rules are unchanged: the values saved, validation, penalty maths and the
 * NT (time 999999) / NS (all point fields null) conventions are the same as before.
 */

let currentEventId = null;
let currentEditingRunId = null;
let currentEvent = null;   // the selected event record
let currentRuns = [];      // runs with roper names, in draw order
let cardHtml = {};         // runId -> last rendered HTML (to redraw only changed cards)
let activeRunId = null;    // the one unrecorded run whose entry is open (others collapse)

// Unsaved entries typed on cards, kept in memory only (never saved as results):
// runId -> { inputId: value | checked }
const draftStore = {};

// Where the coordinator was, so returning from View Results restores it
const recordState = { eventId: null, scrollY: 0 };

const escRecord = (text) => app.escapeHtml(text);
const DEFAULT_PENALTIES = [
    { name: 'One Leg', seconds: 5 },
    { name: 'Barrier', seconds: 5 }
];

// ==================== PAGE & EVENT LOADING ====================

/**
 * Load the Record Runs page. Selects (in order of priority): an event another page asked for
 * (Begin Event, Record Runs →), otherwise the event that was open last time, if still active.
 */
async function loadRecordPage() {
    try {
        currentEditingRunId = null;
        const select = document.getElementById('record-event-select');
        select.value = '';
        document.getElementById('record-teams-section').classList.add('hidden');
        setScoringMode(null);

        await loadEventOptions('record-event-select');

        // Pre-select an event if another page sent us here for one
        if (app.applyPendingSelection('record-event-select')) return;

        // Otherwise come back to where the coordinator left off
        if (recordState.eventId && select.querySelector(`option[value="${recordState.eventId}"]`)) {
            const scrollY = recordState.scrollY;
            select.value = recordState.eventId;
            currentEventId = recordState.eventId;
            await displayTeamsForRecording(currentEventId);
            window.scrollTo(0, scrollY);
            recordState.scrollY = scrollY;
        } else {
            currentEventId = null;
        }
    } catch (error) {
        console.error('Error loading record page:', error);
        app.showNotification('Error loading page', 'error');
    }
}

/**
 * Load event options for dropdown (active events only)
 * @param {string} selectId - ID of the select element
 */
async function loadEventOptions(selectId) {
    try {
        const events = await dbHelpers.getAllEvents();
        const select = document.getElementById(selectId);

        // Keep the default option
        select.innerHTML = '<option value="">Choose an event...</option>';

        // Filter out completed events for record times page
        const activeEvents = events.filter(event => event.status !== 'completed');
        document.getElementById('record-no-events').classList.toggle('hidden', activeEvents.length > 0);

        if (activeEvents.length === 0) {
            select.innerHTML += '<option value="" disabled>No active events available</option>';
            return;
        }

        activeEvents.forEach(event => {
            const option = document.createElement('option');
            option.value = event.id;
            option.textContent = `${event.name} - ${app.formatDate(event.date)}`;
            select.appendChild(option);
        });
    } catch (error) {
        console.error('Error loading event options:', error);
    }
}

/**
 * Handle event selection change
 */
async function handleRecordEventChange(e) {
    const eventId = parseInt(e.target.value);
    currentEditingRunId = null;
    recordState.scrollY = 0;

    if (!eventId) {
        currentEventId = null;
        recordState.eventId = null;
        document.getElementById('record-teams-section').classList.add('hidden');
        setScoringMode(null);
        return;
    }

    currentEventId = eventId;
    recordState.eventId = eventId;
    await displayTeamsForRecording(eventId);
}

/**
 * Show which scoring configuration the selected event uses.
 * @param {Object|null} event
 */
function setScoringMode(event) {
    const el = document.getElementById('record-scoring-mode');
    if (!event) {
        el.classList.add('hidden');
        el.innerHTML = '';
        return;
    }
    const isPoints = event.scoringType === 'points';
    let label;
    let detail;
    if (!isPoints) {
        label = 'Time';
        const penalties = event.penalties || DEFAULT_PENALTIES;
        detail = penalties.length
            ? `Penalties: ${penalties.map(p => `${escRecord(p.name)} +${escRecord(p.seconds)}s`).join(', ')}`
            : 'No penalties';
    } else if (event.pointsTracking === 'separate') {
        label = 'Points · Separate';
        detail = 'Header and heeler scored individually';
    } else {
        label = 'Points · Together';
        detail = 'One score per team';
    }
    el.innerHTML = `
        <span class="sr-only">Scoring:</span>
        <span class="rr-badge rr-badge-active text-sm">${label}</span>
        <span class="block md:inline mt-1 md:mt-0 md:ml-2 text-gray-600">${detail}</span>`;
    el.classList.remove('hidden');
}

// ==================== RENDERING ====================

/** Context shared by every card of the current event. */
function cardContext() {
    const isPoints = !!currentEvent && currentEvent.scoringType === 'points';
    return {
        isPoints,
        isSeparate: isPoints && currentEvent.pointsTracking === 'separate',
        penalties: (currentEvent && currentEvent.penalties) || DEFAULT_PENALTIES
    };
}

/**
 * Full render of the selected event (first load, event change, returning to the page).
 * @param {number} eventId - Event ID
 */
async function displayTeamsForRecording(eventId) {
    try {
        const event = await db.events.get(eventId);
        const runs = await dbHelpers.getRunsWithRopers(eventId);
        // The selection may have changed while loading
        if (eventId !== currentEventId) return;

        currentEvent = event;
        currentRuns = runs;
        cardHtml = {};

        const teamsList = document.getElementById('record-teams-list');
        const teamsSection = document.getElementById('record-teams-section');
        const progressBar = document.getElementById('record-progress-bar');
        setScoringMode(event);

        if (runs.length === 0) {
            progressBar.classList.add('hidden');
            teamsList.innerHTML = '<li class="rr-empty-state">No teams found for this event.</li>';
            teamsSection.classList.remove('hidden');
            return;
        }

        // Check if event date is in the future
        const eventDate = app.parseLocalDate(event.date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        if (eventDate > today) {
            progressBar.classList.add('hidden');
            teamsList.innerHTML = `
                <li class="rr-empty-state">
                    <h3 class="text-lg font-bold text-brand-petrol mb-1">Event Not Started</h3>
                    <p class="text-gray-600">This event is scheduled for <span class="font-semibold">${app.formatDate(event.date)}</span>.</p>
                    <p class="text-gray-600 text-sm mt-1">You cannot record times until the event date arrives.</p>
                </li>`;
            teamsSection.classList.remove('hidden');
            return;
        }

        progressBar.classList.remove('hidden');
        const ctx = cardContext();
        teamsList.innerHTML = runs.map((run, index) => {
            const html = renderRunCard(run, index, ctx);
            cardHtml[run.id] = html;
            return html;
        }).join('');

        runs.forEach(run => restoreDrafts(run.id));
        // Open the next expected run's entry; the rest stay collapsed until tapped
        const nextIndex = nextExpectedIndex();
        activeRunId = nextIndex !== -1 ? runs[nextIndex].id : null;
        updateDynamicState();
        teamsSection.classList.remove('hidden');
    } catch (error) {
        console.error('Error displaying teams:', error);
        app.showNotification('Error loading teams', 'error');
    }
}

/**
 * Reload runs and redraw only the cards whose data or edit state changed.
 */
async function refreshRuns() {
    const eventId = currentEventId;
    const runs = await dbHelpers.getRunsWithRopers(eventId);
    if (eventId !== currentEventId) return;
    currentRuns = runs;
    const ctx = cardContext();
    runs.forEach((run, index) => {
        const html = renderRunCard(run, index, ctx);
        if (cardHtml[run.id] === html) return;
        cardHtml[run.id] = html;
        const existing = cardFor(run.id);
        if (!existing) return;
        existing.insertAdjacentHTML('afterend', html);
        existing.remove();
        restoreDrafts(run.id);
    });
    updateDynamicState();
}

/** Run status used for styling and labels. */
function runStatus(run, ctx) {
    if (currentEditingRunId === run.id) return 'editing';
    if (run.completed) return isFailedRun(run, ctx) ? 'failed' : 'recorded';
    return run.isRerun ? 'rerun' : 'pending';
}

/** NT (time) or NS (points) */
function isFailedRun(run, ctx) {
    if (ctx.isPoints) {
        const has = (v) => v !== null && v !== undefined;
        return !(has(run.points) || has(run.headerPoints) || has(run.heelerPoints));
    }
    return run.time === null || run.time === 999999;
}

/**
 * HTML for one run card. Depends only on the run's data and edit state, never on drafts,
 * "Up next" or "Unsaved" (those are toggled on the element; see updateDynamicState).
 */
function renderRunCard(run, index, ctx) {
    const status = runStatus(run, ctx);
    const isEditing = status === 'editing';
    const showEntry = !run.completed || isEditing;
    const number = index + 1;

    const statusFlag = {
        editing: '<span class="rr-flag rr-flag-editing">Editing</span>',
        rerun: `<span class="rr-flag rr-flag-rerun whitespace-nowrap"><svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z" clip-rule="evenodd"></path></svg><span class="rr-rerun-next">Up next · </span>Rerun<span class="hidden sm:inline"> · ${ctx.isPoints ? 'Needs score entry' : 'Needs time entry'}</span></span>`
    }[status] || '';

    return `<li class="rr-run" data-run-id="${run.id}" data-status="${status}" data-has-entry="${showEntry}" tabindex="-1" aria-labelledby="run-number-${run.id} run-title-${run.id}">
            <span class="rr-flag rr-flag-unsaved rr-flag-floating" data-flag="unsaved" hidden>Unsaved</span>
            <div class="flex items-start gap-3">
                <span id="run-number-${run.id}" class="rr-run-number">#${number}</span>
                <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 min-h-[2.5rem]">
                        <h3 id="run-title-${run.id}" class="rr-run-names">${escRecord(run.headerName)} <span class="text-gray-500 font-normal">&amp;</span> ${escRecord(run.heelerName)}</h3>
                        <span class="rr-flag rr-flag-next" data-flag="next" hidden>Up next</span>
                        ${statusFlag}
                        ${run.completed && !isEditing ? renderResult(run, ctx) : ''}
                    </div>
                </div>
                ${showEntry && !isEditing ? `
                    <button type="button" class="rr-run-open rr-btn rr-btn-sm rr-btn-outline shrink-0" onclick="openRunEntry(${run.id})"
                            aria-expanded="false" aria-controls="entry-${run.id}">${ctx.isPoints ? 'Enter score' : 'Enter time'}<span class="sr-only"> for run ${number}</span></button>` : ''}
                ${run.completed && !isEditing ? `
                    <div class="flex flex-col sm:flex-row gap-2 shrink-0 sm:items-center">
                        <button type="button" onclick="editRunTime(${run.id})" class="rr-btn rr-btn-sm rr-btn-outline" aria-label="Edit run ${number}">Edit</button>
                        <button type="button" onclick="markForRerun(${run.id})" class="rr-btn rr-btn-sm rr-btn-quiet" aria-label="Rerun run ${number}">Rerun</button>
                    </div>` : ''}
            </div>
            ${showEntry ? (ctx.isPoints ? renderPointsEntry(run, ctx, isEditing) : renderTimeEntry(run, ctx, isEditing)) : ''}
        </li>`;
}

/** Recorded result line for a completed run. */
function renderResult(run, ctx) {
    const failed = isFailedRun(run, ctx);
    const check = '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path></svg>';
    if (ctx.isPoints) {
        if (failed) return `<span class="sm:ml-2"><span class="rr-result rr-result-fail">NS (No Score)</span></span>`;
        if (ctx.isSeparate) {
            const h = run.headerPoints ?? 0;
            const e = run.heelerPoints ?? 0;
            return `<span class="sm:ml-2"><span class="rr-result rr-result-ok">${check}Header: ${h} · Heeler: ${e} · Total: ${h + e}</span></span>`;
        }
        return `<span class="sm:ml-2"><span class="rr-result rr-result-ok">${check}<span class="sr-only">Points: </span>${run.points ?? 0} pts</span></span>`;
    }
    if (failed) return `<span class="sm:ml-2"><span class="rr-result rr-result-fail">NT (No Time)</span></span>`;
    const penalties = ctx.penalties;
    const applied = (run.penalties || [])
        .map((on, idx) => on && penalties[idx] ? ` | +${escRecord(penalties[idx].seconds)}s ${escRecord(penalties[idx].name)}` : '')
        .join('');
    return `
        <span class="sm:ml-2 inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <span class="rr-result rr-result-ok">${check}<span class="sr-only">Final Time: </span>${app.formatTime(run.time)}s</span>
            ${run.rawTime ? `<span class="text-sm text-gray-600">Raw: ${app.formatTime(run.rawTime)}s${applied}</span>` : ''}
        </span>`;
}

/** Action buttons for the entry row. */
function entryButtons(run, isEditing, failLabel, saveFn, saveFailFn, recordFn, recordFailFn) {
    if (isEditing) {
        return `
            <button type="button" data-primary onclick="${saveFn}(${run.id})" class="rr-btn rr-btn-primary flex-1 sm:flex-none">Save</button>
            <button type="button" onclick="${saveFailFn}(${run.id})" class="rr-btn rr-btn-quiet flex-1 sm:flex-none">${failLabel}</button>
            <button type="button" onclick="cancelEdit()" class="rr-btn rr-btn-outline flex-1 sm:flex-none">Cancel</button>`;
    }
    return `
        <button type="button" data-primary onclick="${recordFn}(${run.id})" class="rr-btn rr-btn-primary flex-1 sm:flex-none">Record</button>
        <button type="button" onclick="${recordFailFn}(${run.id})" class="rr-btn rr-btn-quiet flex-1 sm:flex-none">${failLabel}</button>`;
}

/** Raw time, penalty toggles, final time preview, Record/No Time. */
function renderTimeEntry(run, ctx, isEditing) {
    const isNoTime = run.time === null || run.time === 999999;
    const rawValue = isEditing && run.rawTime ? run.rawTime : '';
    const check = '<svg class="rr-check" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path></svg>';
    const penaltyToggles = ctx.penalties.map((penalty, penaltyIndex) => {
        const checked = isEditing && run.penalties && run.penalties[penaltyIndex];
        return `
            <label class="rr-penalty">
                <input type="checkbox" id="penalty-${penaltyIndex}-${run.id}" class="penalty-checkbox sr-only"
                       data-penalty-index="${penaltyIndex}" data-penalty-seconds="${escRecord(penalty.seconds)}"
                       ${checked ? 'checked' : ''} onchange="calculateFinalTime(${run.id})">
                <span class="rr-penalty-chip">${check}${escRecord(penalty.name)} (+${escRecord(penalty.seconds)}s)</span>
            </label>`;
    }).join('');

    // One row on wide screens (time, penalties, final time, actions); stacks on phones
    return `
        <div id="entry-${run.id}" class="rr-run-entry mt-3 sm:pl-[3.25rem] flex flex-col lg:flex-row lg:flex-wrap lg:items-end gap-3">
            <div class="flex items-end gap-3">
                <div class="flex-1 min-w-0 sm:flex-none sm:w-40">
                    <label for="raw-time-${run.id}" class="rr-label">Raw time (seconds)</label>
                    <input type="number" id="raw-time-${run.id}" step="0.01" min="0" inputmode="decimal" placeholder="0.00"
                           value="${rawValue}" oninput="calculateFinalTime(${run.id})" class="rr-input text-lg tabular-nums" autocomplete="off">
                </div>
                <!-- Space is always reserved (invisible, not hidden) so the buttons never move while typing -->
                <div id="final-time-${run.id}" class="${isEditing && !isNoTime ? '' : 'invisible'} w-[8.5rem] sm:w-40 shrink-0 pb-2.5 text-sm sm:text-base font-semibold text-brand-petrol tabular-nums whitespace-nowrap" aria-live="polite">
                    Final Time: <span id="final-time-value-${run.id}">${isEditing && !isNoTime ? app.formatTime(run.time) : '0.00'}</span>s
                </div>
            </div>
            ${ctx.penalties.length ? `
                <fieldset class="min-w-0">
                    <legend class="sr-only">Penalties</legend>
                    <div class="flex flex-wrap gap-2">${penaltyToggles}</div>
                </fieldset>` : ''}
            <div class="flex gap-2 lg:ml-auto">
                ${entryButtons(run, isEditing, 'No Time', 'saveEditedTime', 'saveEditedNoTime', 'recordTime', 'recordNoTime')}
            </div>
        </div>`;
}

/** Points input(s) and Record/No Score. */
function renderPointsEntry(run, ctx, isEditing) {
    const value = (v) => isEditing && v != null ? v : '';
    // inputmode="decimal" keeps the existing validation (decimals are currently accepted).
    // No "0" placeholder: zero is a valid score, so an empty box must not look like one.
    const input = (id, label, v) => `
        <div class="sm:w-40">
            <label for="${id}" class="rr-label">${label}</label>
            <input type="number" id="${id}" step="1" min="0" inputmode="decimal"
                   value="${value(v)}" class="rr-input text-lg tabular-nums" autocomplete="off">
        </div>`;
    const inputs = ctx.isSeparate
        ? input(`header-points-${run.id}`, 'Header Points', run.headerPoints) + input(`heeler-points-${run.id}`, 'Heeler Points', run.heelerPoints)
        : input(`points-${run.id}`, 'Points', run.points);
    return `
        <div id="entry-${run.id}" class="rr-run-entry mt-3 sm:pl-[3.25rem]">
            <div class="flex flex-col sm:flex-row sm:items-end gap-3">
                <div class="grid ${ctx.isSeparate ? 'grid-cols-2' : 'grid-cols-1'} sm:flex gap-3">${inputs}</div>
                <div class="flex gap-2 sm:ml-auto">
                    ${entryButtons(run, isEditing, 'No Score', 'saveEditedPoints', 'saveEditedNoScore', 'recordPoints', 'recordNoScore')}
                </div>
            </div>
        </div>`;
}

/**
 * Index of the next expected run ("Up next"):
 *  1. the first run that has not run yet, after the furthest point the draw has reached;
 *  2. otherwise the first run that has not run yet anywhere (a skipped run);
 *  3. otherwise the first run waiting for a rerun.
 * Runs waiting for a rerun count as "reached" (they already ran once), so marking a rerun never
 * pulls "Up next" backward, and a rerun is only up next once no fresh runs are left.
 */
function nextExpectedIndex() {
    let reached = -1;
    currentRuns.forEach((run, i) => { if (run.completed || run.isRerun) reached = i; });
    const isFresh = (run) => !run.completed && !run.isRerun;
    const ahead = currentRuns.findIndex((run, i) => i > reached && isFresh(run));
    if (ahead !== -1) return ahead;
    const skipped = currentRuns.findIndex(isFresh);
    if (skipped !== -1) return skipped;
    return currentRuns.findIndex(run => !run.completed);
}

/**
 * The run whose entry is open. If the active run was just recorded, the next unrecorded run after it
 * takes over immediately, so the entry never collapses for a moment before auto-advance.
 */
function effectiveActiveRunId() {
    const index = currentRuns.findIndex(r => r.id === activeRunId);
    if (index === -1) return null;
    if (!currentRuns[index].completed) return activeRunId;
    const next = currentRuns.find((r, i) => i > index && !r.completed);
    return next ? next.id : null;
}

/** Toggle "Up next", "Unsaved" and open/collapsed on cards, and refresh the progress bar. */
function updateDynamicState() {
    const nextIndex = nextExpectedIndex();
    const openRunId = effectiveActiveRunId();
    currentRuns.forEach((run, i) => {
        const card = cardFor(run.id);
        if (!card) return;
        const isNext = i === nextIndex && currentEditingRunId !== run.id;
        card.dataset.next = String(isNext);
        card.querySelector('[data-flag="next"]').hidden = !isNext;
        const unsaved = hasDraft(run.id) && currentEditingRunId !== run.id;
        card.dataset.unsaved = String(unsaved);
        card.querySelector('[data-flag="unsaved"]').hidden = !unsaved;
        // Entry is open for: the run being edited, the active run, and runs with unsaved entries
        const hasEntry = !run.completed || currentEditingRunId === run.id;
        const expanded = hasEntry && (currentEditingRunId === run.id || openRunId === run.id || unsaved);
        card.dataset.expanded = String(expanded);
        const open = card.querySelector('.rr-run-open');
        if (open) open.setAttribute('aria-expanded', String(expanded));
    });
    renderProgress();
}

/** Compact progress: recorded / total, bar, %, reruns waiting, unsaved entries, completion, Enter hint. */
function renderProgress() {
    const summaryEl = document.getElementById('record-progress-summary');
    const el = document.getElementById('record-progress-detail');
    const total = currentRuns.length;
    const done = currentRuns.filter(r => r.completed).length;          // NT and NS count as recorded
    const reruns = currentRuns.filter(r => !r.completed && r.isRerun).length;
    const unsaved = currentRuns.filter(r => hasDraft(r.id)).length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const allDone = total > 0 && done === total;

    summaryEl.innerHTML = allDone ? `
        <p class="flex items-center gap-2 font-bold text-green-800">
            <svg class="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7"></path></svg>
            <span>All ${total} runs recorded<span class="sr-only"> (${done} of ${total} runs recorded, 100%)</span></span>
        </p>`
        : `<p class="font-bold text-brand-petrol tabular-nums">${done} of ${total} runs recorded</p>`;

    const chips = [
        reruns ? `<span class="rr-flag rr-flag-rerun shrink-0">${reruns} ${reruns === 1 ? 'rerun' : 'reruns'} pending</span>` : '',
        unsaved ? `<span class="rr-flag rr-flag-unsaved shrink-0">${unsaved} unsaved</span>` : ''
    ].join('');
    // Shown only where a physical keyboard is likely (mouse/trackpad devices)
    const hint = allDone ? '' : `<span class="hidden [@media(pointer:fine)]:inline ml-auto text-xs text-gray-600 shrink-0" data-keyboard-hint>
            Press <kbd class="px-1.5 py-0.5 rounded border border-gray-300 bg-gray-50 font-sans font-semibold text-gray-700">Enter</kbd> to record a run</span>`;

    el.innerHTML = `
        ${allDone
            ? `<p class="text-xs sm:text-sm text-gray-600">Review standings, then mark the event completed from View Results.</p>`
            : `<div class="flex items-center gap-3">
                   <div class="flex-1 h-2 rounded-full bg-brand-pale overflow-hidden" aria-hidden="true">
                       <div class="h-full rounded-full bg-brand-teal transition-all duration-300" style="width: ${pct}%"></div>
                   </div>
                   <span class="text-sm text-gray-600 tabular-nums w-10 text-right">${pct}%</span>
               </div>`}
        <div class="mt-1.5 h-6 flex items-center gap-2 overflow-hidden whitespace-nowrap">${chips}${hint}</div>`;
}

// ==================== UNSAVED ENTRIES ====================

/** Whether a run has any unsaved entry (a typed value or a ticked penalty). */
function hasDraft(runId) {
    const draft = draftStore[runId];
    return !!draft && Object.values(draft).some(v => v === true || (typeof v === 'string' && v.trim() !== ''));
}

/** Put in-memory entries back on a freshly drawn card (never on a card being edited). */
function restoreDrafts(runId) {
    if (currentEditingRunId === runId) return;
    const draft = draftStore[runId];
    if (!draft) return;
    Object.entries(draft).forEach(([id, value]) => {
        const input = document.getElementById(id);
        if (!input) return;
        if (input.type === 'checkbox') input.checked = value;
        else input.value = value;
    });
    calculateFinalTime(runId);
}

/** Track typing on cards (not on the card being edited, whose values are already saved). */
function handleEntryInput(e) {
    const input = e.target;
    const card = input.closest('[data-run-id]');
    if (!card || !input.id) return;
    const runId = parseInt(card.dataset.runId);
    if (currentEditingRunId === runId) return;
    draftStore[runId] = draftStore[runId] || {};
    draftStore[runId][input.id] = input.type === 'checkbox' ? input.checked : input.value;
    if (!hasDraft(runId)) delete draftStore[runId];
    updateDynamicState();
}

function clearDraft(runId) {
    delete draftStore[runId];
}

/**
 * Whether any of these runs has an unsaved entry. Manage Events uses this to lock scoring settings
 * while typed-but-unrecorded values exist, so they can't be reinterpreted under another scoring type.
 * @param {number[]} runIds
 */
function hasUnsavedEntriesFor(runIds) {
    return runIds.some(id => hasDraft(id));
}
window.hasUnsavedEntriesFor = hasUnsavedEntriesFor;

/** Count of runs with unsaved entries (for the leave-page warning). */
function unsavedCount() {
    return Object.keys(draftStore).filter(id => hasDraft(parseInt(id))).length;
}

// ==================== AFTER AN ACTION ====================

function cardFor(runId) {
    return document.querySelector(`#record-teams-list > [data-run-id="${runId}"]`);
}

/** Visible and announced confirmation that a result was saved. */
function confirmSaved(runId, message) {
    const card = cardFor(runId);
    if (card) {
        card.classList.add('rr-run-saved');
        setTimeout(() => card.classList.remove('rr-run-saved'), 1500);
    }
    const index = currentRuns.findIndex(r => r.id === runId);
    document.getElementById('record-live').textContent = `Run ${index + 1} ${message}`;
}

/**
 * After recording a new result, move to the next unrecorded run after this one.
 * Never jumps backward to an earlier skipped run, and never takes focus away from
 * another card the coordinator is typing in.
 */
function advanceFrom(runId) {
    const active = document.activeElement;
    const activeCard = active && active.closest ? active.closest('#record-teams-list > [data-run-id]') : null;
    if (activeCard && parseInt(activeCard.dataset.runId) !== runId && active.matches('input, select, textarea')) return;

    const index = currentRuns.findIndex(r => r.id === runId);
    const next = currentRuns.find((r, i) => i > index && !r.completed);
    if (!next) {
        if (activeRunId === runId) {
            activeRunId = null;
            updateDynamicState();
        }
        // Nothing left ahead: keep focus on the card just recorded
        const card = cardFor(runId);
        if (card) card.focus({ preventScroll: true });
        return;
    }
    const nextCard = cardFor(next.id);
    if (!nextCard) return;
    activeRunId = next.id;
    updateDynamicState();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    nextCard.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    const firstInput = nextCard.querySelector('input:not([type="checkbox"])');
    (firstInput || nextCard).focus({ preventScroll: true });
}

/**
 * Open a collapsed run's entry (tap on the card or its Enter time/score button) and focus it.
 * The previously open run collapses unless it has unsaved entries.
 */
function openRunEntry(runId) {
    activeRunId = runId;
    updateDynamicState();
    const card = cardFor(runId);
    const firstInput = card && card.querySelector('.rr-run-entry input:not([type="checkbox"])');
    if (firstInput) firstInput.focus();
}

/** Put focus back on a card's Edit button (after saving or cancelling an edit). */
function focusEditButton(runId) {
    const card = cardFor(runId);
    if (!card) return;
    const edit = card.querySelector('button[onclick^="editRunTime"]');
    (edit || card).focus({ preventScroll: true });
}

async function afterNewResult(runId, message) {
    clearDraft(runId);
    await refreshRuns();
    confirmSaved(runId, message);
    advanceFrom(runId);
    if (typeof updateStats === 'function') updateStats();
}

async function afterEditSaved(runId, message) {
    currentEditingRunId = null;
    clearDraft(runId);
    await refreshRuns();
    confirmSaved(runId, message);
    focusEditButton(runId); // saving an edit never moves to another run
    if (typeof updateStats === 'function') updateStats();
}

// ==================== TIME ====================

/**
 * Show the final time (raw + selected penalties) before saving.
 * @param {number} runId - Run ID
 */
function calculateFinalTime(runId) {
    const rawTimeInput = document.getElementById(`raw-time-${runId}`);
    const finalTimeDisplay = document.getElementById(`final-time-${runId}`);
    const finalTimeValue = document.getElementById(`final-time-value-${runId}`);
    // Points cards have no time inputs
    if (!rawTimeInput || !finalTimeDisplay || !finalTimeValue) return;

    const rawTime = parseFloat(rawTimeInput.value);

    if (!isNaN(rawTime) && rawTime > 0) {
        let finalTime = rawTime;

        // Find all penalty checkboxes for this run and add their seconds
        const penaltyCheckboxes = document.querySelectorAll(`[id^="penalty-"][id$="-${runId}"]`);
        penaltyCheckboxes.forEach(checkbox => {
            if (checkbox.checked) {
                const penaltySeconds = parseFloat(checkbox.dataset.penaltySeconds) || 0;
                finalTime += penaltySeconds;
            }
        });

        finalTimeValue.textContent = finalTime.toFixed(2);
        finalTimeDisplay.classList.remove('invisible');
    } else {
        // invisible (not hidden) keeps its space, so nothing shifts as the preview comes and goes
        finalTimeDisplay.classList.add('invisible');
    }
}

/**
 * Read raw time and penalties from a card. Returns null (after a message) if the time is invalid.
 * Same validation and maths as before.
 */
function readTimeInputs(runId) {
    const rawTimeInput = document.getElementById(`raw-time-${runId}`);
    const rawTime = parseFloat(rawTimeInput.value);

    if (isNaN(rawTime) || rawTime <= 0) {
        app.showNotification('Please enter a valid raw time', 'error');
        rawTimeInput.focus();
        return null;
    }

    // Calculate final time with penalties and collect penalty states
    let finalTime = rawTime;
    const penaltyCheckboxes = document.querySelectorAll(`[id^="penalty-"][id$="-${runId}"]`);
    const penalties = [];

    penaltyCheckboxes.forEach(checkbox => {
        const penaltyIndex = parseInt(checkbox.dataset.penaltyIndex);
        const isChecked = checkbox.checked;
        penalties[penaltyIndex] = isChecked;

        if (isChecked) {
            const penaltySeconds = parseFloat(checkbox.dataset.penaltySeconds) || 0;
            finalTime += penaltySeconds;
        }
    });

    return { rawTime, finalTime, penalties };
}

/**
 * Record a time for a run
 * @param {number} runId - Run ID
 */
async function recordTime(runId) {
    try {
        const data = readTimeInputs(runId);
        if (!data) return;

        await dbHelpers.recordRunTime(runId, {
            rawTime: data.rawTime,
            finalTime: data.finalTime,
            penalties: data.penalties
        });

        app.showNotification('Time recorded successfully!', 'success');
        await afterNewResult(runId, `recorded: ${data.finalTime.toFixed(2)} seconds`);
    } catch (error) {
        console.error('Error recording time:', error);
        app.showNotification('Error recording time', 'error');
    }
}

/**
 * Record a "No Time" for an unrecorded run (missed steer). Routine outcome: no confirmation.
 * @param {number} runId - Run ID
 */
async function recordNoTime(runId) {
    try {
        // Use a very large number (999999) to represent NT - will sort to bottom
        await dbHelpers.recordRunTime(runId, {
            rawTime: null,
            finalTime: 999999, // Sort NT runs to the bottom
            penalties: [] // No penalties for NT
        });

        app.showNotification('No Time recorded', 'success');
        await afterNewResult(runId, 'recorded as No Time');
    } catch (error) {
        console.error('Error recording no time:', error);
        app.showNotification('Error recording no time', 'error');
    }
}

/**
 * Open a recorded run for editing (time or points).
 * @param {number} runId - Run ID
 */
async function editRunTime(runId) {
    currentEditingRunId = runId;
    clearDraft(runId);
    await refreshRuns();
    calculateFinalTime(runId);
    const card = cardFor(runId);
    const firstInput = card && card.querySelector('input:not([type="checkbox"])');
    if (firstInput) firstInput.focus();
}

/**
 * Save edited time for a run
 * @param {number} runId - Run ID
 */
async function saveEditedTime(runId) {
    try {
        const data = readTimeInputs(runId);
        if (!data) return;

        await dbHelpers.recordRunTime(runId, {
            rawTime: data.rawTime,
            finalTime: data.finalTime,
            penalties: data.penalties
        });

        app.showNotification('Time updated successfully!', 'success');
        await afterEditSaved(runId, `updated: ${data.finalTime.toFixed(2)} seconds`);
    } catch (error) {
        console.error('Error saving edited time:', error);
        app.showNotification('Error updating time', 'error');
    }
}

/**
 * Change a recorded run to "No Time". Replaces an existing result, so it asks first.
 * @param {number} runId - Run ID
 */
async function saveEditedNoTime(runId) {
    try {
        const confirmed = await app.confirm(
            'Change this run to No Time (NT)? Its recorded time will be replaced.',
            'Change to No Time?',
            { confirmLabel: 'Change to No Time', cancelLabel: 'Keep Editing' }
        );
        if (!confirmed) return;

        // Use a very large number (999999) to represent NT - will sort to bottom
        await dbHelpers.recordRunTime(runId, {
            rawTime: null,
            finalTime: 999999, // Sort NT runs to the bottom
            penalties: [] // No penalties for NT
        });

        app.showNotification('Updated to No Time', 'success');
        await afterEditSaved(runId, 'changed to No Time');
    } catch (error) {
        console.error('Error updating to no time:', error);
        app.showNotification('Error updating time', 'error');
    }
}

// ==================== POINTS ====================

/**
 * Read the points input(s) on a run card. Returns { points } or { headerPoints, heelerPoints }.
 * Returns null on invalid input (same validation as before).
 */
async function readPointsInputs(runId) {
    const event = await db.events.get(currentEventId);
    const isSeparate = (event?.pointsTracking || 'together') === 'separate';

    if (isSeparate) {
        const headerInput = document.getElementById(`header-points-${runId}`);
        const heelerInput = document.getElementById(`heeler-points-${runId}`);
        const h = parseFloat(headerInput.value);
        const e = parseFloat(heelerInput.value);
        if (isNaN(h) || isNaN(e) || h < 0 || e < 0) {
            app.showNotification('Please enter valid points for both header and heeler', 'error');
            (isNaN(h) || h < 0 ? headerInput : heelerInput).focus();
            return null;
        }
        return { headerPoints: h, heelerPoints: e };
    }

    const input = document.getElementById(`points-${runId}`);
    const p = parseFloat(input.value);
    if (isNaN(p) || p < 0) {
        app.showNotification('Please enter a valid points value', 'error');
        input.focus();
        return null;
    }
    return { points: p };
}

function describePoints(data) {
    return data.points !== undefined
        ? `${data.points} points`
        : `header ${data.headerPoints}, heeler ${data.heelerPoints} points`;
}

/**
 * Record points for a new run.
 */
async function recordPoints(runId) {
    try {
        const data = await readPointsInputs(runId);
        if (!data) return;
        await dbHelpers.recordRunPoints(runId, data);
        app.showNotification('Points recorded successfully!', 'success');
        await afterNewResult(runId, `recorded: ${describePoints(data)}`);
    } catch (error) {
        console.error('Error recording points:', error);
        app.showNotification('Error recording points', 'error');
    }
}

/**
 * Record a "No Score" for an unrecorded points run. Routine outcome: no confirmation.
 */
async function recordNoScore(runId) {
    try {
        await dbHelpers.recordRunPoints(runId, { points: null, headerPoints: null, heelerPoints: null });
        app.showNotification('No Score recorded', 'success');
        await afterNewResult(runId, 'recorded as No Score');
    } catch (error) {
        console.error('Error recording no score:', error);
        app.showNotification('Error recording no score', 'error');
    }
}

/**
 * Save edited points for a run.
 */
async function saveEditedPoints(runId) {
    try {
        const data = await readPointsInputs(runId);
        if (!data) return;
        await dbHelpers.recordRunPoints(runId, data);
        app.showNotification('Points updated successfully!', 'success');
        await afterEditSaved(runId, `updated: ${describePoints(data)}`);
    } catch (error) {
        console.error('Error saving edited points:', error);
        app.showNotification('Error updating points', 'error');
    }
}

/**
 * Change a recorded points run to "No Score". Replaces an existing result, so it asks first.
 */
async function saveEditedNoScore(runId) {
    try {
        const confirmed = await app.confirm(
            'Change this run to No Score (NS)? Its recorded score will be replaced.',
            'Change to No Score?',
            { confirmLabel: 'Change to No Score', cancelLabel: 'Keep Editing' }
        );
        if (!confirmed) return;
        await dbHelpers.recordRunPoints(runId, { points: null, headerPoints: null, heelerPoints: null });
        app.showNotification('Updated to No Score', 'success');
        await afterEditSaved(runId, 'changed to No Score');
    } catch (error) {
        console.error('Error updating to no score:', error);
        app.showNotification('Error updating points', 'error');
    }
}

// ==================== EDIT / RERUN ====================

/**
 * Cancel editing: the recorded result is left unchanged.
 */
async function cancelEdit() {
    const runId = currentEditingRunId;
    currentEditingRunId = null;
    await refreshRuns();
    if (runId) focusEditButton(runId);
}

/**
 * Mark a run for rerun - clears its result and marks it incomplete (existing business logic).
 * @param {number} runId - Run ID
 */
async function markForRerun(runId) {
    try {
        const run = await db.runs.get(runId);

        if (!run) {
            app.showNotification('Run not found', 'error');
            return;
        }

        // Any recorded result (time, NT, points or NS) is confirmed before clearing
        if (run.completed) {
            const event = await db.events.get(currentEventId);
            const result = event && event.scoringType === 'points' ? 'score' : 'time';
            const index = currentRuns.findIndex(r => r.id === runId);
            const confirmed = await app.confirm(
                'Mark this run for rerun?\n\n' +
                `This will clear the existing ${result} and mark the team as needing to rerun. ` +
                `The run will be highlighted until a new ${result} is entered.`,
                `Rerun run ${index + 1}?`,
                { confirmLabel: 'Mark for Rerun', cancelLabel: `Keep ${result === 'score' ? 'Score' : 'Time'}` }
            );

            if (!confirmed) return;
        }

        // Clear all score fields (time and points) and mark as incomplete with rerun flag
        await db.runs.update(runId, {
            time: null,
            rawTime: null,
            points: null,
            headerPoints: null,
            heelerPoints: null,
            penalties: [],
            completed: false,
            recordedAt: null,
            isRerun: true
        });

        app.showNotification('Run marked for rerun', 'success');
        if (currentEditingRunId === runId) currentEditingRunId = null;
        clearDraft(runId);
        await refreshRuns();
        const card = cardFor(runId);
        if (card) card.focus({ preventScroll: true });
        document.getElementById('record-live').textContent = 'Run marked for rerun';

        if (typeof updateStats === 'function') {
            updateStats();
        }
    } catch (error) {
        console.error('Error marking run for rerun:', error);
        app.showNotification('Error marking run for rerun', 'error');
    }
}

// ==================== VIEW RESULTS ====================

/**
 * Navigate to Results page with current event pre-selected (no confirmation).
 * Unsaved entries and the scroll position are kept for when the coordinator comes back.
 */
async function goToResults() {
    if (!currentEventId) {
        app.showNotification('Please select an event first', 'error');
        return;
    }

    // Checking standings mid-event is routine, so there is no "not all runs recorded" warning here
    // (View Results says whether results are complete).
    recordState.eventId = currentEventId;
    recordState.scrollY = window.scrollY;
    app.navigateAndSelect('results', 'results-event-select', currentEventId);
}

// ==================== LISTENERS ====================

document.getElementById('record-event-select').addEventListener('change', handleRecordEventChange);

const teamsListElement = document.getElementById('record-teams-list');
teamsListElement.addEventListener('input', handleEntryInput);
teamsListElement.addEventListener('click', (e) => {
    const card = e.target.closest('[data-run-id]');
    if (!card || card.dataset.expanded !== 'false' || card.dataset.hasEntry !== 'true') return;
    if (e.target.closest('button, a, input, label')) return;
    openRunEntry(parseInt(card.dataset.runId));
});
teamsListElement.addEventListener('change', (e) => {
    if (e.target.type === 'checkbox') handleEntryInput(e);
});

// Enter records the run (or saves an edit). In Points Separate, Enter in Header Points
// moves to Heeler Points when that is still empty, so both scores can be entered first.
teamsListElement.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches('input')) return;
    const card = e.target.closest('[data-run-id]');
    if (!card) return;
    e.preventDefault();
    if (e.target.id.startsWith('header-points-')) {
        const heeler = card.querySelector('input[id^="heeler-points-"]');
        if (heeler && heeler.value.trim() === '') {
            heeler.focus();
            return;
        }
    }
    const primary = card.querySelector('button[data-primary]');
    if (primary) primary.click();
});

// Remember the scroll position while on this page
window.addEventListener('scroll', () => {
    if (window.router && router.currentPage === 'record' && currentEventId) {
        recordState.scrollY = window.scrollY;
    }
}, { passive: true });

// Closing or reloading the app with unsaved entries asks first (in-app navigation keeps them)
window.addEventListener('beforeunload', (e) => {
    if (unsavedCount() > 0) {
        e.preventDefault();
        e.returnValue = '';
    }
});

// Listen for page load events
window.addEventListener('pageload', (e) => {
    if (e.detail.page === 'record') {
        loadRecordPage();
    }
});

// Export functions to global scope
window.recordTime = recordTime;
window.recordNoTime = recordNoTime;
window.editRunTime = editRunTime;
window.saveEditedTime = saveEditedTime;
window.saveEditedNoTime = saveEditedNoTime;
window.cancelEdit = cancelEdit;
window.calculateFinalTime = calculateFinalTime;
window.goToResults = goToResults;
window.markForRerun = markForRerun;
window.openRunEntry = openRunEntry;
window.recordPoints = recordPoints;
window.recordNoScore = recordNoScore;
window.saveEditedPoints = saveEditedPoints;
window.saveEditedNoScore = saveEditedNoScore;

console.log('Record page script loaded');
