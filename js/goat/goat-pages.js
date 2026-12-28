/**
 * Goat Roping screens: Home, Ropers, Events (entries + draw), Record Runs, Results.
 * Each page renders into its own root element; clicks are handled through data-action attributes.
 */
(function () {
    const D = window.goatDraw;
    const data = window.goatData;

    // ---------- Small helpers ----------
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = id => document.getElementById(id);
    const card = (inner, cls = '') => `<div class="bg-white rounded-lg shadow-md p-4 sm:p-6 mb-6 ${cls}">${inner}</div>`;
    const BTN = 'px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
    const BTN_PRIMARY = `${BTN} bg-blue-600 text-white hover:bg-blue-700`;
    const BTN_GREEN = `${BTN} bg-green-600 text-white hover:bg-green-700`;
    const BTN_RED = `${BTN} bg-red-600 text-white hover:bg-red-700`;
    const BTN_GRAY = `${BTN} bg-gray-200 text-gray-800 hover:bg-gray-300`;
    const INPUT = 'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500';
    const notify = (msg, type) => app.showNotification(msg, type);
    const fmt = t => (typeof t === 'number' ? t.toFixed(2) : '');
    const roundName = r => D.ROUND_NAMES[r];

    function extraBadge(team, names) {
        if (!team.extra) return '';
        const side = team.extra.side === 'header' ? 'heading' : 'heeling';
        return `<span class="goat-extra-badge inline-block px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300"
                      title="${esc(names[team.extra.roperId])} was drawn again to even up the sides. They may owe a fee for this go.">
                    Extra draw: ${esc(names[team.extra.roperId])} (${side})
                </span>`;
    }

    function teamLabel(team, names) {
        return `<span class="font-semibold">${esc(names[team.headerId])}</span>
                <span class="text-gray-500">&amp;</span>
                <span class="font-semibold">${esc(names[team.heelerId])}</span>`;
    }

    function eventOptions(events, selectedId) {
        return `<option value="">Select an event...</option>` + events.map(e =>
            `<option value="${e.id}" ${e.id === selectedId ? 'selected' : ''}>${esc(e.name)} - ${esc(app.formatDate(e.date))}</option>`
        ).join('');
    }

    /** Describe where an event is: which round is roping, or finished. */
    async function eventProgress(eventId) {
        const runs = await data.getRuns(eventId);
        const current = runs.reduce((m, r) => Math.max(m, r.round), 0);
        if (current === 0) return 'Not drawn';
        const inRound = runs.filter(r => r.round === current);
        const done = inRound.every(r => r.completed);
        if (current === D.ROUNDS && done) return 'Complete';
        if (done && !inRound.some(r => D.isCatch(r))) return 'Complete (no qualifiers)';
        if (done) return `${roundName(current)} done, ready to start ${roundName(current + 1)}`;
        return `${roundName(current)}: ${inRound.filter(r => r.completed).length} of ${inRound.length} roped`;
    }

    function delegate(root, handlers) {
        root.addEventListener('click', e => {
            const el = e.target.closest('[data-action]');
            if (!el || !root.contains(el)) return;
            const fn = handlers[el.dataset.action];
            if (fn) { e.preventDefault(); fn(el); }
        });
    }

    // =====================================================================
    // Home
    // =====================================================================
    async function renderHome() {
        const root = $('goat-home-root');
        const stats = await data.stats();
        const events = (await data.getEvents()).slice(0, 5);
        const progress = await Promise.all(events.map(e => eventProgress(e.id)));

        root.innerHTML = card(`
            <h2 class="text-2xl font-bold mb-2">Goat Roping</h2>
            <p class="text-gray-600 mb-4">Draw goat roping teams, record three rounds, and find the fastest team on 3.</p>
            <ul class="list-disc pl-5 space-y-1 text-gray-700 text-sm mb-4">
                <li>Each roper can enter up to ${D.MAX_ENTRIES} times, split however they like between heading and heeling.</li>
                <li>Teams are drawn at random. Nobody ropes with themselves and no team is drawn twice.</li>
                <li>If one side is short, ropers on that side are drawn again. Those teams are marked <span class="font-semibold text-amber-800">Extra draw</span>.</li>
                <li>The Round 1 order is random, aiming for about ${D.MIN_RUNS_BETWEEN} runs between each roper's goes. Nobody ropes back to back unless the field is too small to avoid it.</li>
                <li>Everyone ropes Round 1. Teams that catch move on to Round 2, and teams that catch both make the Short Go.</li>
                <li>Lowest total time on 3 wins.</li>
            </ul>
            <div class="flex flex-wrap gap-2">
                <a href="#goat-ropers" class="${BTN_PRIMARY}">Add ropers</a>
                <a href="#goat-events" class="${BTN_PRIMARY}">Create an event</a>
                <a href="#goat-record" class="${BTN_GRAY}">Record runs</a>
                <a href="#goat-results" class="${BTN_GRAY}">View results</a>
                <a href="#goat-help" class="${BTN_GRAY}">How it works</a>
            </div>
        `) + `
            <div class="grid grid-cols-3 gap-3 sm:gap-4 mb-6">
                ${[['Ropers', stats.ropers], ['Events', stats.events], ['Runs recorded', stats.runs]].map(([label, n]) => `
                    <div class="bg-white rounded-lg shadow-md p-4 text-center">
                        <div class="text-2xl sm:text-3xl font-bold text-blue-700">${n}</div>
                        <div class="text-xs sm:text-sm text-gray-600">${label}</div>
                    </div>`).join('')}
            </div>
        ` + card(`
            <h3 class="text-lg font-semibold mb-3">Recent events</h3>
            ${events.length === 0 ? '<p class="text-gray-500 italic">No goat roping events yet.</p>' : `
                <div class="space-y-2">
                    ${events.map((e, i) => `
                        <div class="flex flex-wrap items-center justify-between gap-2 p-3 bg-gray-50 rounded-lg">
                            <div>
                                <div class="font-semibold">${esc(e.name)}</div>
                                <div class="text-xs text-gray-600">${esc(app.formatDate(e.date))} · ${esc(progress[i])}</div>
                            </div>
                            <div class="flex gap-2">
                                <button class="${BTN_GRAY}" data-action="record" data-id="${e.id}">Record</button>
                                <button class="${BTN_GRAY}" data-action="results" data-id="${e.id}">Results</button>
                            </div>
                        </div>`).join('')}
                </div>`}
        `);
    }

    // =====================================================================
    // Ropers
    // =====================================================================
    const roperState = { search: '', editingId: null };

    async function renderRopers() {
        const root = $('goat-ropers-root');
        const ropers = await data.getRopers();
        const term = roperState.search.toLowerCase();
        const shown = term ? ropers.filter(r => r.name.toLowerCase().includes(term)) : ropers;

        root.innerHTML = card(`
            <h2 class="text-xl font-bold mb-1">Goat Roping Ropers</h2>
            <p class="text-sm text-gray-600 mb-4">Add each person once. You choose how many times they head and heel when you set up an event.</p>
            <form id="goat-add-roper-form" class="flex gap-2">
                <input id="goat-roper-name" type="text" required maxlength="60" placeholder="Roper name" class="${INPUT}" autocomplete="off">
                <button type="submit" class="${BTN_PRIMARY} whitespace-nowrap">Add roper</button>
            </form>
        `) + card(`
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 class="text-lg font-semibold">All ropers (${ropers.length})</h3>
                <input id="goat-roper-search" type="search" placeholder="Search..." value="${esc(roperState.search)}"
                       class="px-3 py-2 border border-gray-300 rounded-lg text-sm w-full sm:w-56">
            </div>
            <div id="goat-ropers-list" class="space-y-2">
                ${ropers.length === 0 ? '<p class="text-gray-500 italic">No ropers added yet.</p>'
                : shown.length === 0 ? '<p class="text-gray-500 italic">No ropers match your search.</p>'
                : shown.map(r => roperState.editingId === r.id ? `
                    <form class="goat-rename-form flex flex-wrap gap-2 p-3 bg-blue-50 rounded-lg" data-id="${r.id}">
                        <input type="text" required maxlength="60" value="${esc(r.name)}" class="${INPUT} w-0 flex-1 min-w-0" aria-label="New name">
                        <button type="submit" class="${BTN_GREEN}">Save</button>
                        <button type="button" class="${BTN_GRAY}" data-action="cancel-rename">Cancel</button>
                    </form>` : `
                    <div class="goat-roper-row flex items-center justify-between gap-2 p-3 bg-gray-50 rounded-lg">
                        <span class="font-semibold break-words min-w-0">${esc(r.name)}</span>
                        <div class="flex gap-2 shrink-0">
                            <button class="${BTN_GRAY}" data-action="rename" data-id="${r.id}">Rename</button>
                            <button class="${BTN_RED}" data-action="delete-roper" data-id="${r.id}">Delete</button>
                        </div>
                    </div>`).join('')}
            </div>
        `);

        $('goat-add-roper-form').addEventListener('submit', async e => {
            e.preventDefault();
            const input = $('goat-roper-name');
            if (await addRoper(input.value)) await renderRopers();
            $('goat-roper-name').focus();
        });
        $('goat-roper-search').addEventListener('input', e => {
            roperState.search = e.target.value;
            const pos = e.target.selectionStart;
            renderRopers().then(() => { const s = $('goat-roper-search'); s.focus(); s.setSelectionRange(pos, pos); });
        });
        root.querySelectorAll('.goat-rename-form').forEach(form => form.addEventListener('submit', async e => {
            e.preventDefault();
            const id = +form.dataset.id;
            const name = form.querySelector('input').value.trim();
            if (!name) return;
            if (await data.findRoperByName(name, id)) { notify(`There is already a roper named "${name}".`, 'error'); return; }
            await data.renameRoper(id, name);
            roperState.editingId = null;
            notify('Roper renamed', 'success');
            await renderRopers();
        }));
    }

    /** Add a roper by name. Returns the new id, or null if the name is empty or taken. */
    async function addRoper(rawName) {
        const name = (rawName || '').trim();
        if (!name) { notify('Enter a name', 'error'); return null; }
        if (await data.findRoperByName(name)) { notify(`There is already a roper named "${name}".`, 'error'); return null; }
        const id = await data.addRoper(name);
        notify(`${name} added`, 'success');
        return id;
    }

    // =====================================================================
    // Events: entries and draw
    // =====================================================================
    const eventState = {
        entries: {},          // roperId -> {heading, heeling}
        penalties: null,      // [{name, seconds}] for the event being created
        search: '',
        name: '',
        date: '',
        shownEventId: null,   // event whose draw is shown below the form
        editingEventId: null  // set when the form is editing an existing event's entries
    };

    function resetCreateForm() {
        eventState.entries = {};
        eventState.penalties = data.DEFAULT_PENALTIES.map(p => ({ ...p }));
        eventState.search = '';
        eventState.name = '';
        eventState.date = app.getTodayDate();
        eventState.showProblems = false; // warnings only appear after Draw teams is pressed
        eventState.editingEventId = null;
    }

    /** Load an event back into the form so its ropers and counts can be changed. */
    async function startEditingEntries(eventId) {
        const event = await data.getEvent(eventId);
        if (!event) return;
        const runs = await data.getRuns(eventId);
        if (runs.some(r => r.completed)) {
            notify('Runs have been recorded for this event, so its entries are locked.', 'error');
            return;
        }
        resetCreateForm();
        eventState.editingEventId = eventId;
        eventState.name = event.name;
        eventState.date = event.date;
        eventState.penalties = (event.penalties || []).map(p => ({ ...p }));
        event.entries.forEach(e => { eventState.entries[e.roperId] = { heading: e.heading, heeling: e.heeling }; });
        eventState.shownEventId = null;
        await renderEvents();
        $('goat-create-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function entryList() {
        return Object.entries(eventState.entries).map(([roperId, e]) => ({ roperId: +roperId, heading: e.heading, heeling: e.heeling }));
    }

    function countSelect(roperId, side, value) {
        const label = side === 'heading' ? 'Heading entries' : 'Heeling entries';
        return `<select class="goat-entry-select px-2 py-1.5 border border-gray-300 rounded-lg bg-white text-sm" data-roper="${roperId}" data-side="${side}" aria-label="${label}">
            ${[0, 1, 2, 3, 4].map(n => `<option value="${n}" ${n === value ? 'selected' : ''}>${n}</option>`).join('')}
        </select>`;
    }

    /** Everything that stops a draw: missing details, bad penalties and entry problems. */
    function formProblems(check) {
        const problems = [];
        if (!eventState.name.trim()) problems.push('Give the event a name.');
        if (!eventState.date) problems.push('Pick a date for the event.');
        const { error } = readPenalties();
        if (error) problems.push(error);
        return problems.concat(check.errors);
    }

    /** Once warnings are showing, keep them up to date as the form changes. */
    function refreshWarnings() {
        if (eventState.showProblems) renderEntrySummary();
    }

    async function renderEntrySummary() {
        const names = await data.getRoperNames();
        const check = D.checkEntries(entryList(), names);
        const problems = formProblems(check);
        const box = $('goat-entry-summary');
        if (!box) return { check, problems };
        box.innerHTML = `
            <div class="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <span><span class="font-semibold">${check.headingTotal}</span> heading entries</span>
                <span><span class="font-semibold">${check.heelingTotal}</span> heeling entries</span>
                <span><span class="font-semibold">${check.teamCount}</span> teams</span>
            </div>
            ${check.entries.length === 0 && !eventState.showProblems ? `
                <p class="mt-2 text-sm text-gray-600">Choose heading and heeling entries above to build the draw.</p>` : ''}
            ${eventState.showProblems && problems.length ? `
                <div id="goat-draw-warnings" class="mt-2 text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded p-3">
                    <p class="font-semibold mb-1">Fix ${problems.length === 1 ? 'this' : 'these'} before drawing teams:</p>
                    <ul class="list-disc pl-5 space-y-1">${problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
                </div>` : ''}
        `;

        // Totals per row
        document.querySelectorAll('.goat-entry-total').forEach(el => {
            const e = eventState.entries[el.dataset.roper];
            const total = e ? e.heading + e.heeling : 0;
            el.textContent = total;
            const over = total > D.MAX_ENTRIES;
            el.className = `goat-entry-total inline-block w-8 text-center font-semibold rounded ${over ? 'bg-red-100 text-red-700' : total > 0 ? 'text-gray-900' : 'text-gray-500'}`;
            // Entered ropers stand out; everyone else is muted
            const row = el.closest('.goat-entry-row');
            if (row) {
                const entered = total > 0;
                row.classList.toggle('goat-entered', entered);
                row.classList.toggle('bg-green-50', entered);
                // Inline colour so the list's divide-y border colour can't override it
                row.style.borderLeftColor = entered ? '#22c55e' : 'transparent';
                const nameEl = row.querySelector('.goat-entry-name');
                if (nameEl) nameEl.className = `goat-entry-name text-sm break-words min-w-0 ${entered ? 'font-semibold text-gray-900' : 'font-normal text-gray-500'}`;
            }
        });
        return { check, problems };
    }

    async function renderEvents() {
        const root = $('goat-events-root');
        if (!eventState.penalties) resetCreateForm();
        const ropers = await data.getRopers();
        const events = await data.getEvents();
        const progress = await Promise.all(events.map(e => eventProgress(e.id)));
        const term = eventState.search.toLowerCase();
        const shownRopers = term ? ropers.filter(r => r.name.toLowerCase().includes(term)) : ropers;

        // Drop entries for ropers that were deleted since
        Object.keys(eventState.entries).forEach(id => { if (!ropers.some(r => r.id === +id)) delete eventState.entries[id]; });

        root.innerHTML = card(`
            ${eventState.editingEventId ? `
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h2 class="text-xl font-bold">Edit Entries</h2>
                <button type="button" class="${BTN_GRAY}" data-action="cancel-edit-entries">Cancel editing</button>
            </div>
            <p id="goat-editing-note" class="mb-4 text-sm text-blue-900 bg-blue-50 border border-blue-200 rounded p-2">
                You're editing an event that has already been drawn. Saving draws new teams.
            </p>` : `
            <h2 class="text-xl font-bold mb-4">Create a Goat Roping Event</h2>`}
            <form id="goat-create-form" class="space-y-5" novalidate>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label for="goat-event-name" class="block text-sm font-medium mb-1">Event name</label>
                        <input id="goat-event-name" type="text" required maxlength="80" class="${INPUT}" value="${esc(eventState.name)}" placeholder="e.g. Friday Night Goats">
                    </div>
                    <div>
                        <label for="goat-event-date" class="block text-sm font-medium mb-1">Date</label>
                        <input id="goat-event-date" type="date" required class="${INPUT}" value="${esc(eventState.date)}">
                    </div>
                </div>

                <fieldset class="min-w-0">
                    <legend class="block text-sm font-medium mb-1">Penalties</legend>
                    <p class="text-xs text-gray-500 mb-2">Seconds added to a run's time when the penalty applies.</p>
                    <div id="goat-penalty-list" class="space-y-2">
                        ${eventState.penalties.map((p, i) => `
                            <div class="flex gap-2 items-center">
                                <input type="text" class="goat-penalty-name w-0 flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg text-sm" data-index="${i}" value="${esc(p.name)}" placeholder="Penalty name" aria-label="Penalty name">
                                <input type="number" class="goat-penalty-seconds w-20 sm:w-24 px-3 py-2 border border-gray-300 rounded-lg text-sm" data-index="${i}" value="${esc(p.seconds)}" min="0" step="0.01" aria-label="Penalty seconds">
                                <span class="text-sm text-gray-500">sec</span>
                                <button type="button" class="px-2 py-2 text-red-600 hover:bg-red-50 rounded-lg text-sm" data-action="remove-penalty" data-index="${i}" aria-label="Remove ${esc(p.name || 'penalty')}">Remove</button>
                            </div>`).join('')}
                    </div>
                    <button type="button" class="mt-2 text-sm text-blue-700 hover:underline" data-action="add-penalty">+ Add penalty</button>
                </fieldset>

                <fieldset class="min-w-0">
                    <legend class="block text-sm font-medium mb-1">Entries</legend>
                    <p class="text-xs text-gray-500 mb-2">How many times each roper heads and heels (up to ${D.MAX_ENTRIES} in total). Leave both at 0 for ropers who aren't entered.</p>
                    <div class="flex flex-col sm:flex-row gap-2 mb-3">
                        <input id="goat-entry-search" type="search" placeholder="Search ropers..." value="${esc(eventState.search)}" class="px-3 py-2 border border-gray-300 rounded-lg text-sm flex-1 min-w-0">
                        <div class="flex gap-2 sm:w-80">
                            <input id="goat-quick-roper" type="text" maxlength="60" placeholder="New roper name" class="w-0 px-3 py-2 border border-gray-300 rounded-lg text-sm flex-1 min-w-0" autocomplete="off">
                            <button type="button" class="${BTN_GRAY} whitespace-nowrap" data-action="quick-add">Add</button>
                        </div>
                    </div>
                    ${ropers.length === 0 ? '<p class="text-gray-500 italic text-sm">No ropers yet. Add them above or on the Ropers page.</p>' : `
                    <div class="border border-gray-200 rounded-lg overflow-hidden">
                        <div class="grid grid-cols-[1fr_auto_auto_auto] gap-x-2 sm:gap-x-4 items-center px-3 py-2 bg-gray-100 text-xs font-semibold text-gray-700">
                            <span>Roper</span><span>Heading</span><span>Heeling</span><span>Total</span>
                        </div>
                        <div class="max-h-96 overflow-y-auto divide-y divide-gray-100">
                            ${shownRopers.length === 0 ? '<p class="p-3 text-gray-500 italic text-sm">No ropers match your search.</p>' : shownRopers.map(r => {
                                const e = eventState.entries[r.id] || { heading: 0, heeling: 0 };
                                return `
                                <div class="goat-entry-row grid grid-cols-[1fr_auto_auto_auto] gap-x-2 sm:gap-x-4 items-center px-3 py-2 border-l-4" style="border-left-color: transparent" data-roper="${r.id}">
                                    <span class="goat-entry-name text-sm break-words min-w-0">${esc(r.name)}</span>
                                    ${countSelect(r.id, 'heading', e.heading)}
                                    ${countSelect(r.id, 'heeling', e.heeling)}
                                    <span class="goat-entry-total" data-roper="${r.id}"></span>
                                </div>`;
                            }).join('')}
                        </div>
                    </div>`}
                </fieldset>

                <div id="goat-entry-summary" class="p-3 bg-gray-50 rounded-lg border border-gray-200" aria-live="polite"></div>

                <button id="goat-draw-btn" type="submit" class="${BTN_GREEN} w-full sm:w-auto">${eventState.editingEventId ? 'Save and redraw teams' : 'Draw teams'}</button>
            </form>
        `) + `<div id="goat-draw-section"></div>` + card(`
            <h3 class="text-lg font-semibold mb-3">Goat Roping Events</h3>
            ${events.length === 0 ? '<p class="text-gray-500 italic">No events yet.</p>' : `
            <div class="space-y-2">
                ${events.map((e, i) => `
                    <div class="flex flex-wrap items-center justify-between gap-2 p-3 bg-gray-50 rounded-lg">
                        <div class="min-w-0">
                            <div class="font-semibold break-words">${esc(e.name)}</div>
                            <div class="text-xs text-gray-600">${esc(app.formatDate(e.date))} · ${esc(progress[i])}</div>
                        </div>
                        <div class="flex flex-wrap gap-2">
                            <button class="${BTN_GRAY}" data-action="show-draw" data-id="${e.id}">Draw</button>
                            <button class="${BTN_GRAY}" data-action="record" data-id="${e.id}">Record</button>
                            <button class="${BTN_GRAY}" data-action="results" data-id="${e.id}">Results</button>
                            <button class="${BTN_RED}" data-action="delete-event" data-id="${e.id}">Delete</button>
                        </div>
                    </div>`).join('')}
            </div>`}
        `);

        await renderEntrySummary();
        if (eventState.shownEventId) await renderDraw(eventState.shownEventId);

        // Inputs that keep state without a full re-render
        $('goat-event-name').addEventListener('input', e => { eventState.name = e.target.value; refreshWarnings(); });
        $('goat-event-date').addEventListener('input', e => { eventState.date = e.target.value; refreshWarnings(); });
        root.querySelectorAll('.goat-entry-select').forEach(sel => sel.addEventListener('change', () => {
            const id = sel.dataset.roper;
            const entry = eventState.entries[id] || { heading: 0, heeling: 0 };
            entry[sel.dataset.side] = parseInt(sel.value, 10);
            if (entry.heading + entry.heeling === 0) delete eventState.entries[id];
            else eventState.entries[id] = entry;
            renderEntrySummary();
        }));
        root.querySelectorAll('.goat-penalty-name').forEach(inp => inp.addEventListener('input', () => {
            eventState.penalties[inp.dataset.index].name = inp.value;
            refreshWarnings();
        }));
        root.querySelectorAll('.goat-penalty-seconds').forEach(inp => inp.addEventListener('input', () => {
            eventState.penalties[inp.dataset.index].seconds = inp.value;
            refreshWarnings();
        }));
        $('goat-entry-search').addEventListener('input', e => {
            eventState.search = e.target.value;
            const pos = e.target.selectionStart;
            renderEvents().then(() => { const s = $('goat-entry-search'); s.focus(); s.setSelectionRange(pos, pos); });
        });
        $('goat-quick-roper').addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); quickAddRoper(); }
        });
        $('goat-create-form').addEventListener('submit', e => { e.preventDefault(); createEvent(); });
    }

    async function quickAddRoper() {
        const input = $('goat-quick-roper');
        const id = await addRoper(input.value);
        if (id) {
            eventState.search = '';
            await renderEvents();
            const row = document.querySelector(`.goat-entry-row[data-roper="${id}"] select`);
            if (row) row.focus();
        }
    }

    function readPenalties() {
        const list = eventState.penalties
            .map(p => ({ name: String(p.name || '').trim(), seconds: parseFloat(p.seconds) }))
            .filter(p => p.name || !isNaN(p.seconds));
        const bad = list.find(p => !p.name || isNaN(p.seconds) || p.seconds < 0);
        if (bad) return { error: 'Each penalty needs a name and a number of seconds (0 or more).' };
        return { penalties: list };
    }

    async function createEvent() {
        eventState.showProblems = true;
        const { problems } = await renderEntrySummary();
        if (problems.length) {
            $('goat-entry-summary').scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        const name = eventState.name.trim();
        const date = eventState.date;
        const { penalties } = readPenalties();
        const names = await data.getRoperNames();
        const entries = entryList();
        const draw = D.drawTeams(entries, { names });
        if (draw.error) { notify(draw.error, 'error'); return; }

        let eventId = eventState.editingEventId;
        if (eventId) {
            const ok = await app.confirm(`Save the changes to "${name}"? The current draw will be thrown out and new teams drawn.`, 'Save and redraw');
            if (!ok) return;
            try {
                await data.updateEntries(eventId, { name, date, penalties, entries, teams: draw.teams });
            } catch (err) {
                notify(err.message, 'error');
                return;
            }
            notify(`"${name}" updated and redrawn: ${draw.teams.length} teams`, 'success');
        } else {
            eventId = await data.createEvent({ name, date, penalties, entries, teams: draw.teams });
            notify(`"${name}" drawn: ${draw.teams.length} teams`, 'success');
        }
        resetCreateForm();
        eventState.shownEventId = eventId;
        await renderEvents();
        const section = $('goat-draw-section');
        if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    async function renderDraw(eventId) {
        const section = $('goat-draw-section');
        const event = await data.getEvent(eventId);
        if (!section || !event) { if (section) section.innerHTML = ''; return; }
        const teams = await data.getTeams(eventId);
        const runs = await data.getRuns(eventId);
        const names = await data.getRoperNames();
        const anyRecorded = runs.some(r => r.completed);
        const extras = teams.filter(t => t.extra);

        section.innerHTML = card(`
            <div class="flex flex-wrap items-start justify-between gap-2 mb-3">
                <div>
                    <h3 class="text-lg font-semibold">Draw: ${esc(event.name)}</h3>
                    <p class="text-sm text-gray-600">${teams.length} teams${extras.length ? ` · ${extras.length} extra ${extras.length === 1 ? 'draw' : 'draws'}` : ''} · Round 1 order</p>
                </div>
                <button class="text-sm text-gray-500 hover:text-gray-800" data-action="hide-draw" aria-label="Close draw">Close</button>
            </div>
            <ol id="goat-draw-list" class="space-y-2 mb-4">
                ${teams.map(t => `
                    <li class="goat-draw-team flex flex-wrap items-center gap-x-3 gap-y-1 p-3 bg-gray-50 rounded-lg">
                        <span class="text-lg font-bold text-gray-500 w-8">#${t.drawOrder}</span>
                        <span>${teamLabel(t, names)}</span>
                        ${extraBadge(t, names)}
                    </li>`).join('')}
            </ol>
            <div class="flex flex-wrap gap-2">
                <button class="${BTN_GREEN}" data-action="record" data-id="${eventId}">Record runs</button>
                <button class="${BTN_GRAY}" data-action="edit-entries" data-id="${eventId}" ${anyRecorded ? 'disabled title="Runs have been recorded, so the entries are locked."' : ''}>Edit entries</button>
                <button class="${BTN_GRAY}" data-action="redraw" data-id="${eventId}" ${anyRecorded ? 'disabled title="Runs have been recorded, so the draw is locked."' : ''}>Redraw</button>
            </div>
            ${anyRecorded ? '<p class="mt-2 text-xs text-gray-600">Runs have been recorded, so the entries and draw are locked.</p>' : ''}
        `);
    }

    async function redraw(eventId) {
        const event = await data.getEvent(eventId);
        const ok = await app.confirm(`Throw out the current draw for "${event.name}" and draw new teams?`, 'Redraw teams');
        if (!ok) return;
        const names = await data.getRoperNames();
        const draw = D.drawTeams(event.entries, { names });
        if (draw.error) { notify(draw.error, 'error'); return; }
        try {
            await data.redraw(eventId, draw.teams);
            notify('New draw made', 'success');
        } catch (err) {
            notify(err.message, 'error');
        }
        await renderEvents();
    }

    async function deleteEvent(eventId) {
        const event = await data.getEvent(eventId);
        const ok = await app.confirm(`Delete "${event.name}" and all of its runs? This can't be undone.`, 'Delete event');
        if (!ok) return;
        await data.deleteEvent(eventId);
        if (eventState.shownEventId === eventId) eventState.shownEventId = null;
        if (eventState.editingEventId === eventId) resetCreateForm();
        if (recordState.eventId === eventId) recordState.eventId = null;
        if (resultsState.eventId === eventId) resultsState.eventId = null;
        notify('Event deleted', 'success');
        await renderEvents();
    }

    // =====================================================================
    // Record runs
    // =====================================================================
    const recordState = { eventId: null, round: null, editingRunId: null };

    async function renderRecord() {
        const root = $('goat-record-root');
        const events = await data.getEvents();
        if (recordState.eventId && !events.some(e => e.id === recordState.eventId)) recordState.eventId = null;

        let body = '';
        if (recordState.eventId) body = await recordBody(recordState.eventId);

        root.innerHTML = card(`
            <h2 class="text-xl font-bold mb-3">Record Goat Roping Runs</h2>
            <label for="goat-record-event" class="block text-sm font-medium mb-1">Event</label>
            <select id="goat-record-event" class="${INPUT} bg-white">${eventOptions(events, recordState.eventId)}</select>
            ${events.length === 0 ? '<p class="text-sm text-gray-500 mt-2">No events yet. <a href="#goat-events" class="text-blue-700 underline">Create one</a>.</p>' : ''}
        `) + body;

        $('goat-record-event').addEventListener('change', e => {
            recordState.eventId = parseInt(e.target.value, 10) || null;
            recordState.round = null;
            recordState.editingRunId = null;
            renderRecord();
        });
        root.querySelectorAll('.goat-raw-time, .goat-penalty-check').forEach(el => {
            el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => previewTime(+el.dataset.run));
        });
        root.querySelectorAll('.goat-raw-time').forEach(el => el.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); saveTime(+el.dataset.run); }
        }));
    }

    async function recordBody(eventId) {
        const event = await data.getEvent(eventId);
        const teams = await data.getTeams(eventId);
        const runs = await data.getRuns(eventId);
        const names = await data.getRoperNames();
        const current = runs.reduce((m, r) => Math.max(m, r.round), 0);
        if (current === 0) return card('<p class="text-gray-500 italic">This event has no teams drawn.</p>');
        const round = recordState.round && recordState.round <= current ? recordState.round : current;
        recordState.round = round;

        const teamById = {};
        teams.forEach(t => { teamById[t.id] = t; });
        const roundRuns = runs.filter(r => r.round === round).sort((a, b) => a.order - b.order);
        const done = roundRuns.filter(r => r.completed).length;
        const roundComplete = done === roundRuns.length;
        const penalties = event.penalties || [];

        const tabs = [1, 2, 3].map(r => {
            const available = r <= current;
            const active = r === round;
            return `<button class="goat-round-tab px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold ${active ? 'bg-blue-600 text-white' : available ? 'bg-gray-100 text-gray-800 hover:bg-gray-200' : 'bg-gray-50 text-gray-400 cursor-not-allowed'}"
                            data-action="round-tab" data-round="${r}" ${available ? '' : 'disabled'} aria-pressed="${active}">${roundName(r)}</button>`;
        }).join('');

        // Short go: leader on 3 and the time each team still to rope needs
        const sg = round === D.ROUNDS ? D.shortGoPicture(teams, runs) : null;
        // Each team's times from earlier rounds, for the running total
        const earlier = {};
        runs.filter(r => r.round < round && D.isCatch(r)).forEach(r => { (earlier[r.teamId] = earlier[r.teamId] || []).push(r); });
        Object.values(earlier).forEach(list => list.sort((a, b) => a.round - b.round));
        const cards = roundRuns.map(run => runCard(run, teamById[run.teamId], names, penalties, round < current, sg, earlier[run.teamId] || [])).join('');
        let timeToBeat = '';
        if (sg) {
            const next = roundRuns.find(r => !r.completed);
            const nextNeed = next && sg.needs[next.teamId];
            const leaderText = sg.leader
                ? `<div class="text-sm text-blue-900"><span class="font-semibold">Leader:</span> ${sg.leader.teams.map(t => teamLabel(t, names)).join(' <span class="text-gray-500">and</span> ')}
                       · <span class="font-bold">${fmt(sg.leader.total)}</span> on 3</div>`
                : `<div class="text-sm text-blue-900">No one has caught in the short go yet. The first team to catch sets the time to beat.</div>`;
            let nextText = '';
            if (next && nextNeed) {
                const who = `#${next.order} ${teamLabel(teamById[next.teamId], names)}`;
                nextText = nextNeed.beat === null
                    ? `<div class="mt-1 text-sm">Up next: ${who}. Any catch takes the lead.</div>`
                    : nextNeed.canWin
                        ? `<div class="mt-1 text-base">Up next: ${who}<br><span class="goat-time-to-beat inline-block mt-1 px-2 py-0.5 rounded bg-yellow-200 text-yellow-900 font-bold">Short go time to beat: ${fmt(nextNeed.beat)}</span>
                               <span class="text-xs text-gray-700">(after penalties; faster wins 1st, ${fmt(nextNeed.beat)} ties)</span></div>`
                        : `<div class="mt-1 text-sm">Up next: ${who}. They're ${fmt(-nextNeed.beat)} behind the leader on 2 and can't reach 1st.</div>`;
            }
            timeToBeat = `<div id="goat-short-go-leader" class="mt-3 pt-3 border-t border-blue-200" aria-live="polite">${leaderText}${nextText}</div>`;
        }

        // What happens after this round
        let footer = '';
        if (round === current) {
            if (!roundComplete) {
                footer = round === D.ROUNDS
                    ? `<p class="text-sm text-gray-600">Record every run in the Short Go to finish the event.</p>`
                    : `<p class="text-sm text-gray-600">Record every run in ${roundName(round)} to see who moves on.</p>`;
            } else if (round < D.ROUNDS) {
                const qualifiers = D.qualifiersFor(round + 1, teams, runs);
                footer = qualifiers.length === 0
                    ? `<p class="text-sm text-gray-700 mb-3">No team caught in ${roundName(round)}, so nobody moves on. The event is over.</p>
                       <button class="${BTN_PRIMARY}" data-action="results" data-id="${eventId}">View results</button>`
                    : `<p class="text-sm text-gray-700 mb-3">${qualifiers.length} ${qualifiers.length === 1 ? 'team' : 'teams'} caught and move on to ${roundName(round + 1)}${round + 1 === 3 ? ' (they rope slowest total first, leader last)' : ''}.</p>
                       <button class="${BTN_GREEN}" data-action="start-round" data-round="${round + 1}">Start ${roundName(round + 1)}</button>`;
            } else {
                footer = `<p class="text-sm text-gray-700 mb-3">The short go is done.</p>
                          <button class="${BTN_PRIMARY}" data-action="results" data-id="${eventId}">View results</button>`;
            }
            if (round > 1 && done === 0) {
                footer += `<div class="mt-3"><button class="text-sm text-gray-600 underline hover:text-gray-900" data-action="undo-round" data-round="${round}">Undo starting ${roundName(round)}</button></div>`;
            }
        } else {
            footer = `<p class="text-sm text-gray-600">${roundName(current)} has started. You can still fix times here, but a catch can't be changed to a no time (or the other way) because that would change who moved on.</p>`;
        }

        return `
            <div class="flex flex-wrap gap-2 mb-4" role="group" aria-label="Rounds">${tabs}</div>
            <div class="sticky top-0 z-10 mb-4 p-3 sm:p-4 bg-blue-50 rounded-lg border border-blue-300 shadow-md">
                <div class="flex items-center justify-between">
                    <div>
                        <h3 class="font-semibold text-blue-900">${roundName(round)}</h3>
                        <p class="text-sm text-blue-700">${done} of ${roundRuns.length} runs recorded</p>
                    </div>
                    <div class="text-2xl font-bold text-blue-900">${done}/${roundRuns.length}</div>
                </div>
                <div class="mt-2 w-full bg-blue-200 rounded-full h-2">
                    <div class="bg-blue-600 h-2 rounded-full" style="width:${roundRuns.length ? (done / roundRuns.length) * 100 : 0}%"></div>
                </div>
                ${timeToBeat}
            </div>
            <div id="goat-run-list" class="space-y-3 mb-6">${cards}</div>
            ${card(footer)}
        `;
    }

    /** "R1 7.20 + R2 8.50" */
    function roundBreakdown(parts) {
        return parts.map(p => `R${p.round} ${fmt(p.time)}`).join(' + ');
    }

    function runCard(run, team, names, penalties, locked, sg = null, earlierRuns = []) {
        const prior = Math.round(earlierRuns.reduce((sum, r) => sum + r.time, 0) * 100) / 100;
        const editing = recordState.editingRunId === run.id;
        const showForm = !run.completed || editing;
        const need = sg && !run.completed ? sg.needs[team.id] : null;
        const needLine = !need ? ''
            : need.beat === null ? `<div class="goat-need text-xs text-gray-700 mt-1">${fmt(need.onTwo)} on 2 · any catch takes the lead</div>`
            : need.canWin ? `<div class="goat-need text-xs text-gray-700 mt-1">${fmt(need.onTwo)} on 2 · needs under <span class="font-bold text-yellow-900 bg-yellow-100 px-1 rounded">${fmt(need.beat)}</span> to win (${fmt(need.beat)} ties)</div>`
            : `<div class="goat-need text-xs text-gray-700 mt-1">${fmt(need.onTwo)} on 2 · can't reach 1st</div>`;
        // Lets the time preview say whether a run would take the lead
        const previewData = (need ? `data-on-two="${need.onTwo}" data-leader="${sg.leader ? sg.leader.total : ''}" ` : '')
            + `data-round="${run.round}" data-prior="${prior}" data-breakdown="${esc(roundBreakdown(earlierRuns))}"`;
        const applied = (run.penalties || []).map((on, i) => on && penalties[i] ? `+${penalties[i].seconds}s ${penalties[i].name}` : '').filter(Boolean);

        const result = !run.completed ? '' : run.noTime
            ? `<div class="text-sm font-semibold text-red-600">NT (No Time)</div>`
            : `<div class="goat-run-time text-sm font-semibold text-green-700">${roundName(run.round)}: ${fmt(run.time)}s</div>
               ${applied.length ? `<div class="text-xs text-gray-600">Raw ${fmt(run.rawTime)}s · ${esc(applied.join(' · '))}</div>` : ''}
               ${earlierRuns.length ? `<div class="goat-run-total text-sm font-semibold text-gray-900">Total on ${run.round}: ${fmt(prior + run.time)}s
                   <span class="text-xs font-normal text-gray-600">(${esc(roundBreakdown([...earlierRuns, run]))})</span></div>` : ''}`;

        const form = !showForm ? '' : `
            <div class="mt-3 space-y-2">
                <div class="flex flex-wrap gap-2 items-end">
                    <div class="flex-1 min-w-[8rem]">
                        <label for="goat-raw-${run.id}" class="block text-xs font-medium mb-1">Raw time (seconds)</label>
                        <input id="goat-raw-${run.id}" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0.00"
                               class="goat-raw-time ${INPUT}" data-run="${run.id}" value="${editing && run.rawTime != null ? run.rawTime : ''}">
                    </div>
                    <button class="${BTN_GREEN}" data-action="save-time" data-run="${run.id}">${editing ? 'Save' : 'Record'}</button>
                    <button class="${BTN_RED}" data-action="no-time" data-run="${run.id}">No Time</button>
                    ${editing ? `<button class="${BTN_GRAY}" data-action="cancel-edit">Cancel</button>` : ''}
                </div>
                ${penalties.length ? `<div class="flex flex-wrap gap-2">
                    ${penalties.map((p, i) => `
                        <label class="flex items-center gap-2 cursor-pointer bg-gray-50 hover:bg-gray-100 px-3 py-2 rounded-lg border border-gray-200 text-sm">
                            <input type="checkbox" class="goat-penalty-check w-5 h-5" data-run="${run.id}" data-index="${i}" data-seconds="${esc(p.seconds)}"
                                   ${editing && run.penalties && run.penalties[i] ? 'checked' : ''}>
                            <span>${esc(p.name)} (+${esc(p.seconds)}s)</span>
                        </label>`).join('')}
                </div>` : ''}
                <div id="goat-final-${run.id}" class="text-sm font-semibold text-blue-700" aria-live="polite"></div>
            </div>`;

        return `
            <div class="goat-run-card p-4 bg-white rounded-lg shadow-sm border ${run.completed && !editing ? 'border-green-300' : 'border-gray-200'}" data-run="${run.id}" ${previewData}>
                <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="flex items-start gap-3 min-w-0">
                        <span class="text-lg font-bold text-gray-500">#${run.order}</span>
                        <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-x-2">${teamLabel(team, names)}</div>
                            ${team.extra ? `<div class="mt-1">${extraBadge(team, names)}</div>` : ''}
                            ${!editing ? `<div class="mt-1">${result}</div>` : ''}
                            ${needLine}
                        </div>
                    </div>
                    ${run.completed && !editing ? `<button class="${BTN_GRAY}" data-action="edit-run" data-run="${run.id}" ${locked ? 'data-locked="1"' : ''}>Edit</button>` : ''}
                </div>
                ${form}
            </div>`;
    }

    function readRunForm(runId) {
        const raw = parseFloat($(`goat-raw-${runId}`)?.value);
        const checks = [...document.querySelectorAll(`.goat-penalty-check[data-run="${runId}"]`)];
        const penalties = [];
        let added = 0;
        checks.forEach(c => {
            penalties[+c.dataset.index] = c.checked;
            if (c.checked) added += parseFloat(c.dataset.seconds) || 0;
        });
        return { raw, penalties, time: Math.round((raw + added) * 100) / 100 };
    }

    function previewTime(runId) {
        const out = $(`goat-final-${runId}`);
        if (!out) return;
        const { raw, time } = readRunForm(runId);
        if (isNaN(raw) || raw <= 0) { out.textContent = ''; return; }
        const cardEl = document.querySelector(`.goat-run-card[data-run="${runId}"]`);
        const round = cardEl ? +cardEl.dataset.round : 1;
        let text = `${roundName(round)} time: ${time.toFixed(2)}s`;
        if (cardEl && cardEl.dataset.breakdown) {
            const total = Math.round((parseFloat(cardEl.dataset.prior) + time) * 100) / 100;
            text += ` · Total on ${round}: ${total.toFixed(2)}s (${cardEl.dataset.breakdown} + R${round} ${time.toFixed(2)})`;
            if (cardEl.dataset.onTwo) {
                const leader = cardEl.dataset.leader ? parseFloat(cardEl.dataset.leader) : null;
                const verdict = leader === null || total < leader ? 'takes the lead'
                    : total === leader ? 'ties for the lead'
                    : `${(total - leader).toFixed(2)} behind the leader`;
                text += `, ${verdict}`;
            }
        }
        out.textContent = text;
    }

    /** Block changes that would flip a catch/no-time after the next round has started. */
    async function changeAllowed(runId, willCatch) {
        const run = await goatDb.runs.get(runId);
        if (!run.completed) return true;
        const current = await data.currentRound(run.eventId);
        if (run.round < current && D.isCatch(run) !== willCatch) {
            notify(`${roundName(current)} has already started, so this run can't change between a catch and a no time.`, 'error');
            return false;
        }
        return true;
    }

    async function saveTime(runId) {
        const { raw, penalties, time } = readRunForm(runId);
        if (isNaN(raw) || raw <= 0) { notify('Enter a raw time greater than 0', 'error'); return; }
        if (!(await changeAllowed(runId, true))) return;
        await data.recordTime(runId, { rawTime: raw, time, penalties });
        notify(`Time recorded: ${time.toFixed(2)}s`, 'success');
        recordState.editingRunId = null;
        await renderRecord();
    }

    async function saveNoTime(runId) {
        if (!(await changeAllowed(runId, false))) return;
        const ok = await app.confirm('Record this run as a No Time? The team will not move on to the next round.', 'No Time');
        if (!ok) return;
        await data.recordNoTime(runId);
        notify('No Time recorded', 'success');
        recordState.editingRunId = null;
        await renderRecord();
    }

    async function startRound(round) {
        const eventId = recordState.eventId;
        const teams = await data.getTeams(eventId);
        const runs = await data.getRuns(eventId);
        const previous = runs.filter(r => r.round === round - 1);
        if (previous.some(r => !r.completed)) { notify(`Finish ${roundName(round - 1)} first`, 'error'); return; }
        const qualifiers = D.qualifiersFor(round, teams, runs);
        if (qualifiers.length === 0) { notify('No teams qualified', 'error'); return; }
        try {
            await data.startRound(eventId, round, qualifiers.map(t => t.id));
        } catch (err) {
            notify(err.message, 'error');
        }
        recordState.round = round;
        recordState.editingRunId = null;
        notify(`${roundName(round)} started with ${qualifiers.length} ${qualifiers.length === 1 ? 'team' : 'teams'}`, 'success');
        await renderRecord();
        window.scrollTo(0, 0);
    }

    async function undoRound(round) {
        const ok = await app.confirm(`Undo starting ${roundName(round)}? Its run list will be removed. You can start it again after fixing ${roundName(round - 1)}.`, `Undo ${roundName(round)}`);
        if (!ok) return;
        try {
            await data.undoRound(recordState.eventId, round);
            recordState.round = round - 1;
            notify(`${roundName(round)} removed`, 'success');
        } catch (err) {
            notify(err.message, 'error');
        }
        await renderRecord();
    }

    // =====================================================================
    // Results
    // =====================================================================
    const resultsState = { eventId: null };

    function cell(run) {
        if (!run) return '<span class="text-gray-300">–</span>';
        if (!run.completed) return '<span class="text-gray-500 italic">pending</span>';
        if (run.noTime) return '<span class="text-red-600 font-semibold">NT</span>';
        return fmt(run.time);
    }

    function ordinal(n) {
        const s = ['th', 'st', 'nd', 'rd'];
        const v = n % 100;
        return n + (s[(v - 20) % 10] || s[v] || s[0]);
    }

    /** Results as cards on phones and a table on wider screens. */
    function standingsList(rows, names) {
        return `
        <ol class="sm:hidden space-y-2">
            ${rows.map(r => `
                <li class="goat-result-card p-3 rounded-lg border ${r.place === 1 && r.catches === D.ROUNDS ? 'bg-yellow-50 border-yellow-300' : 'bg-gray-50 border-gray-200'}">
                    <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                            <div class="font-bold">${r.place ? ordinal(r.place) : '–'}</div>
                            <div class="flex flex-wrap gap-x-1">${teamLabel(r.team, names)}</div>
                            ${r.team.extra ? `<div class="mt-1">${extraBadge(r.team, names)}</div>` : ''}
                        </div>
                        <div class="text-right shrink-0">
                            <div class="font-semibold">${r.catches ? fmt(r.total) : '–'}</div>
                            <div class="text-xs text-gray-500">${r.catches ? `on ${r.catches}` : ''}</div>
                        </div>
                    </div>
                    <div class="mt-2 grid grid-cols-3 gap-2 text-xs text-center">
                        ${[1, 2, 3].map(n => `<div class="bg-white rounded border border-gray-200 py-1"><div class="text-gray-500">${n === 3 ? 'Short Go' : `R${n}`}</div><div class="font-medium">${cell(r.rounds[n])}</div></div>`).join('')}
                    </div>
                    <div class="mt-1 text-xs text-gray-600">${esc(r.status)}</div>
                </li>`).join('')}
        </ol>
        <div class="hidden sm:block overflow-x-auto">
            <table class="min-w-full text-sm">
                <thead>
                    <tr class="text-left text-xs uppercase text-gray-600 border-b">
                        <th class="px-3 py-2">Place</th>
                        <th class="px-3 py-2">Team</th>
                        <th class="px-3 py-2 text-right">R1</th>
                        <th class="px-3 py-2 text-right">R2</th>
                        <th class="px-3 py-2 text-right">Short Go</th>
                        <th class="px-3 py-2 text-right">Total</th>
                        <th class="px-3 py-2">Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows.map(r => `
                        <tr class="goat-result-row border-b border-gray-100 ${r.place === 1 && r.catches === D.ROUNDS ? 'bg-yellow-50' : ''}">
                            <td class="px-3 py-2 font-bold whitespace-nowrap">${r.place ? ordinal(r.place) : '–'}</td>
                            <td class="px-3 py-2">
                                <div class="whitespace-nowrap">${teamLabel(r.team, names)}</div>
                                ${r.team.extra ? `<div class="mt-1">${extraBadge(r.team, names)}</div>` : ''}
                            </td>
                            <td class="px-3 py-2 text-right whitespace-nowrap">${cell(r.rounds[1])}</td>
                            <td class="px-3 py-2 text-right whitespace-nowrap">${cell(r.rounds[2])}</td>
                            <td class="px-3 py-2 text-right whitespace-nowrap">${cell(r.rounds[3])}</td>
                            <td class="px-3 py-2 text-right font-semibold whitespace-nowrap">${r.catches ? `${fmt(r.total)}${r.catches < D.ROUNDS ? ` <span class="text-xs font-normal text-gray-500">on ${r.catches}</span>` : ''}` : '–'}</td>
                            <td class="px-3 py-2 text-xs text-gray-600 whitespace-nowrap">${esc(r.status)}</td>
                        </tr>`).join('')}
                </tbody>
            </table>
        </div>
        `;
    }

    async function renderResults() {
        const root = $('goat-results-root');
        const events = await data.getEvents();
        if (resultsState.eventId && !events.some(e => e.id === resultsState.eventId)) resultsState.eventId = null;

        let body = '';
        if (resultsState.eventId) {
            const eventId = resultsState.eventId;
            const event = await data.getEvent(eventId);
            const teams = await data.getTeams(eventId);
            const runs = await data.getRuns(eventId);
            const names = await data.getRoperNames();
            const rows = D.standings(teams, runs);
            const progress = await eventProgress(eventId);
            const extraRows = rows.filter(r => r.team.extra);
            const top = D.topPlaces(rows);
            const rest = rows.filter(r => !top.includes(r));

            body = card(`
                <div class="flex flex-wrap items-start justify-between gap-2 mb-3">
                    <div>
                        <h3 class="text-lg font-semibold">${esc(event.name)}</h3>
                        <p class="text-sm text-gray-600">${esc(app.formatDate(event.date))} · ${esc(progress)}</p>
                    </div>
                    <button class="${BTN_GRAY}" data-action="export-csv">Export CSV</button>
                </div>
                <p class="text-xs text-gray-500 mb-3">Ranked by rounds caught, then lowest total time. Teams with equal totals share a place, so a tie for 10th shows every tied team.</p>
                <h4 class="text-base font-semibold mb-2">Top ${D.TOP_PLACES}</h4>
                ${top.length ? standingsList(top, names) : '<p class="text-sm text-gray-500 italic">No team has caught yet.</p>'}
                ${rest.length ? `
                    <details id="goat-other-teams" class="mt-4">
                        <summary class="cursor-pointer text-sm font-semibold text-gray-700 py-2">Other teams (${rest.length})</summary>
                        <div class="mt-2">${standingsList(rest, names)}</div>
                    </details>` : ''}
            `) + (extraRows.length ? card(`
                <h3 class="text-lg font-semibold mb-1">Extra draws</h3>
                <p class="text-sm text-gray-600 mb-3">These ropers were drawn again to even up the sides. Check whether they owe a fee for the extra go.</p>
                <ul id="goat-extra-list" class="space-y-1 text-sm">
                    ${extraRows.map(r => `
                        <li class="p-2 bg-amber-50 border border-amber-200 rounded">
                            <span class="font-semibold">${esc(names[r.team.extra.roperId])}</span> (${r.team.extra.side === 'header' ? 'heading' : 'heeling'})
                            on ${esc(names[r.team.headerId])} &amp; ${esc(names[r.team.heelerId])}:
                            ${r.place ? `${ordinal(r.place)} place, ${esc(r.status)}` : esc(r.status)}
                        </li>`).join('')}
                </ul>
            `) : '');
        }

        root.innerHTML = card(`
            <h2 class="text-xl font-bold mb-3">Goat Roping Results</h2>
            <label for="goat-results-event" class="block text-sm font-medium mb-1">Event</label>
            <select id="goat-results-event" class="${INPUT} bg-white">${eventOptions(events, resultsState.eventId)}</select>
        `) + body;

        $('goat-results-event').addEventListener('change', e => {
            resultsState.eventId = parseInt(e.target.value, 10) || null;
            renderResults();
        });
    }

    function csvCell(v) {
        const s = String(v ?? '');
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    async function exportCsv() {
        const eventId = resultsState.eventId;
        const event = await data.getEvent(eventId);
        const teams = await data.getTeams(eventId);
        const runs = await data.getRuns(eventId);
        const names = await data.getRoperNames();
        const rows = D.standings(teams, runs);
        const runText = run => !run ? '' : !run.completed ? 'pending' : run.noTime ? 'NT' : fmt(run.time);
        const lines = [
            ['Place', 'Header', 'Heeler', 'Round 1', 'Round 2', 'Short Go', 'Total', 'Rounds caught', 'Status', 'Extra draw'],
            ...rows.map(r => [
                r.place || '',
                names[r.team.headerId],
                names[r.team.heelerId],
                runText(r.rounds[1]),
                runText(r.rounds[2]),
                runText(r.rounds[3]),
                r.catches ? fmt(r.total) : '',
                r.catches,
                r.status,
                r.team.extra ? `${names[r.team.extra.roperId]} (${r.team.extra.side === 'header' ? 'heading' : 'heeling'})` : ''
            ])
        ];
        const csv = lines.map(l => l.map(csvCell).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${event.name.replace(/[^a-z0-9]+/gi, '_')}_${event.date}_goat_results.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        notify('Results exported', 'success');
    }

    // =====================================================================
    // Wiring
    // =====================================================================
    function openRecord(eventId) {
        recordState.eventId = eventId;
        recordState.round = null;
        recordState.editingRunId = null;
        router.navigate('goat-record');
    }

    function openResults(eventId) {
        resultsState.eventId = eventId;
        router.navigate('goat-results');
    }

    const shared = {
        record: el => openRecord(+el.dataset.id),
        results: el => openResults(+el.dataset.id)
    };

    delegate($('goat-home-root'), shared);

    delegate($('goat-ropers-root'), {
        rename: el => { roperState.editingId = +el.dataset.id; renderRopers().then(() => document.querySelector('.goat-rename-form input')?.focus()); },
        'cancel-rename': () => { roperState.editingId = null; renderRopers(); },
        'delete-roper': async el => {
            const id = +el.dataset.id;
            const names = await data.getRoperNames();
            const used = await data.eventsUsingRoper(id);
            const msg = used.length
                ? `${names[id]} is entered in ${used.length} ${used.length === 1 ? 'event' : 'events'}. Their results stay in those events. Delete them from the roper list?`
                : `Delete ${names[id]}?`;
            if (!(await app.confirm(msg, 'Delete roper'))) return;
            await data.deleteRoper(id);
            notify('Roper deleted', 'success');
            renderRopers();
        }
    });

    delegate($('goat-events-root'), {
        ...shared,
        'add-penalty': () => { eventState.penalties.push({ name: '', seconds: 5 }); renderEvents().then(() => { const inputs = document.querySelectorAll('.goat-penalty-name'); inputs[inputs.length - 1]?.focus(); }); },
        'remove-penalty': el => { eventState.penalties.splice(+el.dataset.index, 1); renderEvents(); },
        'quick-add': () => quickAddRoper(),
        'show-draw': el => { eventState.shownEventId = +el.dataset.id; renderDraw(eventState.shownEventId).then(() => $('goat-draw-section').scrollIntoView({ behavior: 'smooth', block: 'start' })); },
        'hide-draw': () => { eventState.shownEventId = null; $('goat-draw-section').innerHTML = ''; },
        redraw: el => redraw(+el.dataset.id),
        'edit-entries': el => startEditingEntries(+el.dataset.id),
        'cancel-edit-entries': () => { resetCreateForm(); renderEvents(); },
        'delete-event': el => deleteEvent(+el.dataset.id)
    });

    delegate($('goat-record-root'), {
        ...shared,
        'round-tab': el => { recordState.round = +el.dataset.round; recordState.editingRunId = null; renderRecord(); },
        'save-time': el => saveTime(+el.dataset.run),
        'no-time': el => saveNoTime(+el.dataset.run),
        'edit-run': el => {
            recordState.editingRunId = +el.dataset.run;
            renderRecord().then(() => { previewTime(recordState.editingRunId); $(`goat-raw-${recordState.editingRunId}`)?.focus(); });
        },
        'cancel-edit': () => { recordState.editingRunId = null; renderRecord(); },
        'start-round': el => startRound(+el.dataset.round),
        'undo-round': el => undoRound(+el.dataset.round)
    });

    delegate($('goat-results-root'), {
        'export-csv': () => exportCsv()
    });

    const loaders = {
        'goat-home': renderHome,
        'goat-ropers': renderRopers,
        'goat-events': renderEvents,
        'goat-record': renderRecord,
        'goat-results': renderResults
    };

    window.addEventListener('pageload', e => {
        const load = loaders[e.detail.page];
        if (load) load().catch(err => { console.error(err); notify('Something went wrong loading this page', 'error'); });
    });

    window.goatUI = { renderHome, renderRopers, renderEvents, renderRecord, renderResults, resetCreateForm };
})();
