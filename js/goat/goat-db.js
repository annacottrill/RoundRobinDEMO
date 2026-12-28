/**
 * Goat Roping database. Separate from the Round Robin database so the two apps never share
 * or overwrite each other's ropers, events or runs.
 */
(function () {
    const goatDb = new Dexie('GoatRopingDB');

    goatDb.version(1).stores({
        // One record per person. No position: a roper can head, heel, or both in each event.
        ropers: '++id, name',
        // entries: [{roperId, heading, heeling}], penalties: [{name, seconds}]
        events: '++id, date, createdAt',
        // One team per header/heeler pairing. extra: null | {side, roperId}
        teams: '++id, eventId',
        // One run per team per round (1, 2, 3 = short go)
        runs: '++id, eventId, teamId, round, [eventId+round]'
    });

    const DEFAULT_PENALTIES = [{ name: 'One Leg', seconds: 5 }];

    const goatData = {
        DEFAULT_PENALTIES,

        // ---------- Ropers ----------
        async addRoper(name) {
            return goatDb.ropers.add({ name: name.trim(), deleted: false, createdAt: new Date() });
        },
        async getRopers() {
            const all = await goatDb.ropers.toArray();
            return all.filter(r => !r.deleted).sort((a, b) => a.name.localeCompare(b.name));
        },
        async getRoperNames() {
            const map = {};
            (await goatDb.ropers.toArray()).forEach(r => { map[r.id] = r.deleted ? `${r.name} (deleted)` : r.name; });
            return map;
        },
        async findRoperByName(name, exceptId = null) {
            const lower = name.trim().toLowerCase();
            const all = await this.getRopers();
            return all.find(r => r.name.toLowerCase() === lower && r.id !== exceptId) || null;
        },
        async renameRoper(id, name) {
            return goatDb.ropers.update(id, { name: name.trim() });
        },
        async deleteRoper(id) {
            return goatDb.ropers.update(id, { deleted: true });
        },
        async eventsUsingRoper(id) {
            const events = await goatDb.events.toArray();
            return events.filter(e => (e.entries || []).some(en => en.roperId === id));
        },

        // ---------- Events ----------
        async createEvent({ name, date, penalties, entries, teams }) {
            return goatDb.transaction('rw', goatDb.events, goatDb.teams, goatDb.runs, async () => {
                const eventId = await goatDb.events.add({
                    name, date, penalties, entries,
                    status: 'active',
                    createdAt: new Date()
                });
                await this._saveDraw(eventId, teams);
                return eventId;
            });
        },
        async _saveDraw(eventId, teams) {
            const teamIds = await goatDb.teams.bulkAdd(
                teams.map((t, i) => ({ eventId, headerId: t.headerId, heelerId: t.heelerId, extra: t.extra || null, drawOrder: i + 1 })),
                { allKeys: true }
            );
            await goatDb.runs.bulkAdd(teamIds.map((teamId, i) => blankRun(eventId, teamId, 1, i + 1)));
        },
        /** Replace the draw. Only allowed before any run has been recorded. */
        async redraw(eventId, teams) {
            return goatDb.transaction('rw', goatDb.teams, goatDb.runs, async () => {
                const recorded = await goatDb.runs.where('eventId').equals(eventId).filter(r => r.completed).count();
                if (recorded > 0) throw new Error('Runs have already been recorded for this event.');
                await goatDb.runs.where('eventId').equals(eventId).delete();
                await goatDb.teams.where('eventId').equals(eventId).delete();
                await this._saveDraw(eventId, teams);
            });
        },
        /** Change an event's details and entries, and replace its draw. Only before any run is recorded. */
        async updateEntries(eventId, { name, date, penalties, entries, teams }) {
            return goatDb.transaction('rw', goatDb.events, goatDb.teams, goatDb.runs, async () => {
                const recorded = await goatDb.runs.where('eventId').equals(eventId).filter(r => r.completed).count();
                if (recorded > 0) throw new Error('Runs have already been recorded for this event, so its entries are locked.');
                await goatDb.events.update(eventId, { name, date, penalties, entries });
                await goatDb.runs.where('eventId').equals(eventId).delete();
                await goatDb.teams.where('eventId').equals(eventId).delete();
                await this._saveDraw(eventId, teams);
            });
        },
        async getEvents() {
            return (await goatDb.events.toArray()).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id);
        },
        async getEvent(id) {
            return goatDb.events.get(id);
        },
        async updateEvent(id, changes) {
            return goatDb.events.update(id, changes);
        },
        async deleteEvent(id) {
            return goatDb.transaction('rw', goatDb.events, goatDb.teams, goatDb.runs, async () => {
                await goatDb.runs.where('eventId').equals(id).delete();
                await goatDb.teams.where('eventId').equals(id).delete();
                await goatDb.events.delete(id);
            });
        },

        // ---------- Teams and runs ----------
        async getTeams(eventId) {
            return (await goatDb.teams.where('eventId').equals(eventId).toArray()).sort((a, b) => a.drawOrder - b.drawOrder);
        },
        async getRuns(eventId) {
            return goatDb.runs.where('eventId').equals(eventId).toArray();
        },
        /** Highest round that has runs (1 once the event is drawn). */
        async currentRound(eventId) {
            const runs = await this.getRuns(eventId);
            return runs.reduce((max, r) => Math.max(max, r.round), 0);
        },
        async recordTime(runId, { rawTime, time, penalties }) {
            return goatDb.runs.update(runId, { rawTime, time, penalties, noTime: false, completed: true, recordedAt: new Date() });
        },
        async recordNoTime(runId) {
            return goatDb.runs.update(runId, { rawTime: null, time: null, penalties: [], noTime: true, completed: true, recordedAt: new Date() });
        },
        async startRound(eventId, round, teamIds) {
            const existing = await goatDb.runs.where({ eventId, round }).count();
            if (existing > 0) throw new Error(`${goatDraw.ROUND_NAMES[round]} has already started.`);
            await goatDb.runs.bulkAdd(teamIds.map((teamId, i) => blankRun(eventId, teamId, round, i + 1)));
        },
        /** Undo starting a round. Only allowed while nothing in that round is recorded. */
        async undoRound(eventId, round) {
            return goatDb.transaction('rw', goatDb.runs, async () => {
                const runs = await goatDb.runs.where({ eventId, round }).toArray();
                if (runs.some(r => r.completed)) throw new Error('Runs have already been recorded in this round.');
                await goatDb.runs.bulkDelete(runs.map(r => r.id));
            });
        },

        // ---------- Utility ----------
        async stats() {
            return {
                ropers: (await this.getRopers()).length,
                events: await goatDb.events.count(),
                runs: await goatDb.runs.filter(r => r.completed).count()
            };
        },
        async clearAll() {
            await Promise.all([goatDb.ropers.clear(), goatDb.events.clear(), goatDb.teams.clear(), goatDb.runs.clear()]);
        }
    };

    function blankRun(eventId, teamId, round, order) {
        return { eventId, teamId, round, order, rawTime: null, time: null, penalties: [], noTime: false, completed: false };
    }

    window.goatDb = goatDb;
    window.goatData = goatData;
})();
