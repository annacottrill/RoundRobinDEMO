/**
 * View Results Page JavaScript
 * Handles displaying event results and standings
 */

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
        labels: {
            success: isPoints ? 'Scored' : 'Catch',
            fail: isPoints ? 'NS' : 'NT',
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
 * Load the results page
 */
async function loadResultsPage() {
    try {
        // Reset page state
        document.getElementById('results-event-select').value = '';
        document.getElementById('results-section').classList.add('hidden');

        const events = await dbHelpers.getAllEvents();
        const select = document.getElementById('results-event-select');

        // Keep the default option
        select.innerHTML = '<option value="">Choose an event...</option>';

        if (events.length === 0) {
            select.innerHTML += '<option value="" disabled>No events available</option>';
            return;
        }

        events.forEach(event => {
            const option = document.createElement('option');
            option.value = event.id;
            option.textContent = `${event.name} - ${app.formatDate(event.date)}`;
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
        document.getElementById('results-section').classList.add('hidden');
        return;
    }

    await displayResults(eventId);
}

/**
 * Display results for an event
 * @param {number} eventId - Event ID
 */
async function displayResults(eventId) {
    try {
        const event = await dbHelpers.getEvent(eventId);
        const allRuns = await dbHelpers.getRunsByEvent(eventId);
        const completedRuns = allRuns.filter(r => r.completed);
        const stats = await dbHelpers.getRoperStatistics(eventId);
        const cfg = buildScoringConfig(event);

        const resultsSection = document.getElementById('results-section');
        const resultsContainer = document.getElementById('results-container');

        // Check if all runs are completed
        const allCompleted = allRuns.length === completedRuns.length;
        const isEventCompleted = event.status === 'completed';

        let html = '';

        // Show Places to Pay banner if configured
        if (event.placesToPay && event.placesToPay > 0) {
            html += `
                <div class="mb-4 p-4 bg-amber-50 border border-amber-300 rounded-lg">
                    <div class="flex items-center gap-2">
                        <svg class="w-6 h-6 text-amber-600" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"></path>
                        </svg>
                        <div>
                            <p class="text-amber-900 font-bold">Paying Top ${event.placesToPay} Place${event.placesToPay !== 1 ? 's' : ''}</p>
                            <p class="text-amber-700 text-sm">Highlighted rows indicate money positions</p>
                        </div>
                    </div>
                </div>
            `;
        }

        // Show financial summary if money management is configured
        // HIDDEN: Financial tracking disabled
        // if (event.entryFee || event.stockFeePercent || (event.payouts && event.payouts.length > 0)) {
        //     const entryFee = event.entryFee || 0;
        //     const stockFeePercent = event.stockFeePercent || 0;
        //     const payouts = event.payouts || [];

        //     // Count total participants
        //     const totalParticipants = event.roperIds ? event.roperIds.length : 0;

        //     // Calculate totals
        //     const totalCollections = entryFee * totalParticipants;
        //     const stockFeeAmount = totalCollections * (stockFeePercent / 100);

        //     let totalPayouts = 0;
        //     payouts.forEach(payout => {
        //         totalPayouts += (payout.headerAmount || 0) + (payout.heelerAmount || 0);
        //     });

        //     const totalProfit = totalCollections - stockFeeAmount - totalPayouts;

        //     html += `
        //         <div class="mb-4 p-4 bg-green-50 border border-green-300 rounded-lg">
        //             <div class="flex items-center gap-2 mb-3">
        //                 <svg class="w-5 h-5 text-green-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        //                     <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
        //                 </svg>
        //                 <h3 class="text-lg font-bold text-green-900">Financial Summary</h3>
        //             </div>
        //             <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
        //                 <div class="bg-white p-3 rounded border border-green-200">
        //                     <div class="text-xs text-gray-600 mb-1">Total Collections</div>
        //                     <div class="text-lg font-bold text-green-700">$${totalCollections.toFixed(2)}</div>
        //                     <div class="text-xs text-gray-500">${totalParticipants} × $${entryFee.toFixed(2)}</div>
        //                 </div>
        //                 <div class="bg-white p-3 rounded border border-green-200">
        //                     <div class="text-xs text-gray-600 mb-1">Stock Fee (${stockFeePercent}%)</div>
        //                     <div class="text-lg font-bold text-green-700">$${stockFeeAmount.toFixed(2)}</div>
        //                 </div>
        //                 <div class="bg-white p-3 rounded border border-green-200">
        //                     <div class="text-xs text-gray-600 mb-1">Total Payouts</div>
        //                     <div class="text-lg font-bold text-green-700">$${totalPayouts.toFixed(2)}</div>
        //                 </div>
        //                 <div class="bg-white p-3 rounded border border-green-200">
        //                     <div class="text-xs text-gray-600 mb-1">Total Profit</div>
        //                     <div class="text-lg font-bold text-green-700">$${totalProfit.toFixed(2)}</div>
        //                 </div>
        //             </div>
        //             ${payouts.length > 0 ? `
        //                 <div class="mt-3 p-3 bg-white rounded border border-green-200">
        //                     <div class="text-sm font-semibold text-gray-700 mb-2">Payout Breakdown:</div>
        //                     <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
        //                         ${payouts.map(payout => {
        //                             const placeLabel = payout.place === 1 ? '1st' : payout.place === 2 ? '2nd' : payout.place === 3 ? '3rd' : `${payout.place}th`;
        //                             return `
        //                                 <div class="flex justify-between items-center p-2 bg-gray-50 rounded">
        //                                     <span class="font-semibold">${placeLabel}:</span>
        //                                     <span>H: $${(payout.headerAmount || 0).toFixed(2)} / L: $${(payout.heelerAmount || 0).toFixed(2)}</span>
        //                                 </div>
        //                             `;
        //                         }).join('')}
        //                     </div>
        //                 </div>
        //             ` : ''}
        //         </div>
        //     `;
        // }

        // Show event status and completion button
        if (completedRuns.length > 0) {
            if (isEventCompleted) {
                html += `
                    <div class="mb-4 p-4 bg-green-50 border border-green-300 rounded-lg flex justify-between items-center">
                        <div>
                            <p class="text-sm text-green-800">
                                <strong>✓ Event Completed</strong><br>
                                This event is finalized. ${completedRuns.length} of ${allRuns.length} runs recorded.
                            </p>
                        </div>
                        <button onclick="markEventActive(${eventId})"
                                class="px-4 py-2 bg-brand-teal text-white rounded-lg hover:bg-brand-teal-dark text-sm whitespace-nowrap">
                            Reactivate Event
                        </button>
                    </div>
                `;
            } else if (allCompleted) {
                html += `
                    <div class="mb-4 p-4 bg-brand-pale border border-brand-teal/40 rounded-lg flex justify-between items-center">
                        <div>
                            <p class="text-sm text-brand-petrol">
                                <strong>All ${cfg.isPoints ? 'scores' : 'times'} recorded!</strong><br>
                                All ${allRuns.length} runs have been completed. Ready to finalize this event?
                            </p>
                        </div>
                        <button onclick="markEventCompleted(${eventId})"
                                class="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm whitespace-nowrap">
                            Mark as Completed
                        </button>
                    </div>
                `;
            } else {
                html += `
                    <div class="mb-4 p-4 bg-yellow-50 border border-yellow-300 rounded-lg flex justify-between items-center">
                        <div>
                            <p class="text-sm text-yellow-800">
                                <strong>⚠ Warning:</strong> Not all ${cfg.isPoints ? 'scores' : 'times'} have been entered yet.<br>
                                ${completedRuns.length} of ${allRuns.length} runs completed.
                            </p>
                        </div>
                        <button onclick="goToRecordTimes(${eventId})"
                                class="px-4 py-2 bg-brand-teal text-white rounded-lg hover:bg-brand-teal-dark text-sm whitespace-nowrap">
                            Record Runs →
                        </button>
                    </div>
                `;
            }
        }

        if (completedRuns.length === 0) {
            html += `
                <div class="p-8 text-center">
                    <p class="text-gray-500 italic mb-4">No completed runs yet.</p>
                    <button onclick="goToRecordTimes(${eventId})"
                            class="px-6 py-3 bg-brand-teal text-white rounded-lg hover:bg-brand-teal-dark font-semibold">
                        Go to Record Runs →
                    </button>
                </div>
            `;
            resultsContainer.innerHTML = html;
            resultsSection.classList.remove('hidden');
            return;
        }

        // Headers Rankings
        html += `
            <div class="mb-6">
                <h3 class="text-xl font-bold text-blue-800 mb-3 flex items-center gap-2">
                    <span class="inline-block w-4 h-4 rounded-full bg-blue-600"></span>
                    Header Rankings
                </h3>
                <div class="overflow-x-auto -mx-3 sm:mx-0">
                    <table class="w-full border-collapse bg-white rounded-lg overflow-hidden shadow-sm text-xs sm:text-base">
                        <thead>
                            <tr class="bg-blue-100">
                                <th class="border border-blue-200 p-1 sm:p-3 text-left">Rank</th>
                                <th class="border border-blue-200 p-1 sm:p-3 text-left">Name</th>
                                <th class="border border-blue-200 p-1 sm:p-3 text-center">Runs</th>
                                <th class="border border-blue-200 p-1 sm:p-3 text-center">${cfg.labels.success}</th>
                                <th class="border border-blue-200 p-1 sm:p-3 text-center">${cfg.labels.fail}</th>
                                <th class="border border-blue-200 p-1 sm:p-3 text-center">${cfg.labels.total}</th>
                                <th class="border border-blue-200 p-1 sm:p-3 text-center">${cfg.labels.avg}</th>
                                <th class="border border-blue-200 p-1 sm:p-3 text-center">${cfg.labels.best}</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${stats.headers.map((header, index, array) => {
                                // Calculate actual rank based on ties (uses mode-appropriate average)
                                let actualRank = 1;
                                for (let i = 0; i < index; i++) {
                                    if (array[i].catches !== header.catches || Math.abs(cfg.getAvg(array[i]) - cfg.getAvg(header)) > 0.001) {
                                        actualRank = i + 2;
                                    }
                                }

                                let isTied = false;
                                if (index > 0) {
                                    const prev = array[index - 1];
                                    isTied = prev.catches === header.catches && Math.abs(cfg.getAvg(prev) - cfg.getAvg(header)) < 0.001;
                                }

                                if (!isTied && index > 0) {
                                    actualRank = index + 1;
                                }

                                const isPayingPlace = event.placesToPay && actualRank <= event.placesToPay && header.catches > 0;

                                let rankBadge = `<span class="font-bold text-gray-700">${actualRank}</span>`;
                                if (actualRank === 1 && header.catches > 0) {
                                    rankBadge = `<span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-yellow-400 text-yellow-900 font-bold">1</span>`;
                                } else if (actualRank === 2 && header.catches > 0) {
                                    rankBadge = `<span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-gray-300 text-gray-700 font-bold">2</span>`;
                                } else if (actualRank === 3 && header.catches > 0) {
                                    rankBadge = `<span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-orange-400 text-orange-900 font-bold">3</span>`;
                                }

                                let rowClass = '';
                                if (isPayingPlace) {
                                    rowClass = 'bg-amber-50 font-semibold border-l-4 border-amber-400';
                                } else if (actualRank <= 3 && header.catches > 0) {
                                    rowClass = 'bg-blue-50 font-semibold';
                                }

                                return `
                                    <tr class="${rowClass}">
                                        <td class="border border-blue-200 p-1 sm:p-3 text-center">${rankBadge}</td>
                                        <td class="border border-blue-200 p-1 sm:p-3">${app.escapeHtml(header.name)}</td>
                                        <td class="border border-blue-200 p-1 sm:p-3 text-center font-bold text-gray-700">${header.totalRuns}</td>
                                        <td class="border border-blue-200 p-1 sm:p-3 text-center font-bold text-green-600">${header.catches}</td>
                                        <td class="border border-blue-200 p-1 sm:p-3 text-center ${header.noTimes > 0 ? 'text-red-600' : 'text-gray-400'}">${header.noTimes}</td>
                                        <td class="border border-blue-200 p-1 sm:p-3 text-center font-mono">${header.catches > 0 ? cfg.formatTotal(cfg.getTotal(header)) : '—'}</td>
                                        <td class="border border-blue-200 p-1 sm:p-3 text-center font-mono">${header.catches > 0 ? cfg.formatAvg(cfg.getAvg(header)) : '—'}</td>
                                        <td class="border border-blue-200 p-1 sm:p-3 text-center font-mono">${cfg.getBest(header) != null ? cfg.formatBest(cfg.getBest(header)) : '—'}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        // Heelers Rankings
        html += `
            <div class="mb-6">
                <h3 class="text-xl font-bold text-green-800 mb-3 flex items-center gap-2">
                    <span class="inline-block w-4 h-4 rounded-full bg-green-600"></span>
                    Heeler Rankings
                </h3>
                <div class="overflow-x-auto -mx-3 sm:mx-0">
                    <table class="w-full border-collapse bg-white rounded-lg overflow-hidden shadow-sm text-xs sm:text-base">
                        <thead>
                            <tr class="bg-green-100">
                                <th class="border border-green-200 p-1 sm:p-3 text-left">Rank</th>
                                <th class="border border-green-200 p-1 sm:p-3 text-left">Name</th>
                                <th class="border border-green-200 p-1 sm:p-3 text-center">Runs</th>
                                <th class="border border-green-200 p-1 sm:p-3 text-center">${cfg.labels.success}</th>
                                <th class="border border-green-200 p-1 sm:p-3 text-center">${cfg.labels.fail}</th>
                                <th class="border border-green-200 p-1 sm:p-3 text-center">${cfg.labels.total}</th>
                                <th class="border border-green-200 p-1 sm:p-3 text-center">${cfg.labels.avg}</th>
                                <th class="border border-green-200 p-1 sm:p-3 text-center">${cfg.labels.best}</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${stats.heelers.map((heeler, index, array) => {
                                let actualRank = 1;
                                for (let i = 0; i < index; i++) {
                                    if (array[i].catches !== heeler.catches || Math.abs(cfg.getAvg(array[i]) - cfg.getAvg(heeler)) > 0.001) {
                                        actualRank = i + 2;
                                    }
                                }

                                let isTied = false;
                                if (index > 0) {
                                    const prev = array[index - 1];
                                    isTied = prev.catches === heeler.catches && Math.abs(cfg.getAvg(prev) - cfg.getAvg(heeler)) < 0.001;
                                }

                                if (!isTied && index > 0) {
                                    actualRank = index + 1;
                                }

                                const isPayingPlace = event.placesToPay && actualRank <= event.placesToPay && heeler.catches > 0;

                                let rankBadge = `<span class="font-bold text-gray-700">${actualRank}</span>`;
                                if (actualRank === 1 && heeler.catches > 0) {
                                    rankBadge = `<span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-yellow-400 text-yellow-900 font-bold">1</span>`;
                                } else if (actualRank === 2 && heeler.catches > 0) {
                                    rankBadge = `<span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-gray-300 text-gray-700 font-bold">2</span>`;
                                } else if (actualRank === 3 && heeler.catches > 0) {
                                    rankBadge = `<span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-orange-400 text-orange-900 font-bold">3</span>`;
                                }

                                let rowClass = '';
                                if (isPayingPlace) {
                                    rowClass = 'bg-amber-50 font-semibold border-l-4 border-amber-400';
                                } else if (actualRank <= 3 && heeler.catches > 0) {
                                    rowClass = 'bg-green-50 font-semibold';
                                }

                                return `
                                    <tr class="${rowClass}">
                                        <td class="border border-green-200 p-1 sm:p-3 text-center">${rankBadge}</td>
                                        <td class="border border-green-200 p-1 sm:p-3">${app.escapeHtml(heeler.name)}</td>
                                        <td class="border border-green-200 p-1 sm:p-3 text-center font-bold text-gray-700">${heeler.totalRuns}</td>
                                        <td class="border border-green-200 p-1 sm:p-3 text-center font-bold text-green-600">${heeler.catches}</td>
                                        <td class="border border-green-200 p-1 sm:p-3 text-center ${heeler.noTimes > 0 ? 'text-red-600' : 'text-gray-400'}">${heeler.noTimes}</td>
                                        <td class="border border-green-200 p-1 sm:p-3 text-center font-mono">${heeler.catches > 0 ? cfg.formatTotal(cfg.getTotal(heeler)) : '—'}</td>
                                        <td class="border border-green-200 p-1 sm:p-3 text-center font-mono">${heeler.catches > 0 ? cfg.formatAvg(cfg.getAvg(heeler)) : '—'}</td>
                                        <td class="border border-green-200 p-1 sm:p-3 text-center font-mono">${cfg.getBest(heeler) != null ? cfg.formatBest(cfg.getBest(heeler)) : '—'}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        // Individual Statistics
        html += await generateIndividualStatistics(eventId, stats, event, cfg);

        // Export button
        html += `
            <div class="mt-6 flex justify-center">
                <button onclick="exportResultsToCSV(${eventId})"
                        class="px-6 py-3 bg-purple-600 text-white rounded-lg hover:bg-purple-700 flex items-center gap-2">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                    </svg>
                    Export Results to CSV
                </button>
            </div>
        `;

        resultsContainer.innerHTML = html;
        resultsSection.classList.remove('hidden');
    } catch (error) {
        console.error('Error displaying results:', error);
        app.showNotification('Error loading results', 'error');
    }
}

/**
 * Generate individual statistics section showing each roper's per-run results.
 * Branches on the event's scoring type so points events use points values/labels.
 * @param {number} eventId - Event ID
 * @param {Object} stats - Statistics object with headers and heelers
 * @param {Object} event - Event record (for scoringType/pointsTracking)
 * @param {Object} cfg - Config from buildScoringConfig(event)
 * @returns {Promise<string>} - HTML string
 */
async function generateIndividualStatistics(eventId, stats, event, cfg) {
    const runs = await dbHelpers.getRunsWithRopers(eventId);
    const isSeparatePoints = cfg.isPoints && event.pointsTracking === 'separate';

    // Group runs by roper
    const headerRuns = {};
    const heelerRuns = {};

    runs.forEach(run => {
        if (!run.completed) return;

        let headerValue, heelerValue, headerHas, heelerHas;
        if (cfg.isPoints) {
            headerValue = isSeparatePoints ? run.headerPoints : run.points;
            heelerValue = isSeparatePoints ? run.heelerPoints : run.points;
            headerHas = headerValue !== null && headerValue !== undefined;
            heelerHas = heelerValue !== null && heelerValue !== undefined;
        } else {
            headerValue = run.time;
            heelerValue = run.time;
            headerHas = run.time !== null && run.time < 999999;
            heelerHas = headerHas;
        }

        if (!headerRuns[run.headerId]) {
            headerRuns[run.headerId] = { name: run.headerName, runs: [] };
        }
        headerRuns[run.headerId].runs.push({
            partner: run.heelerName,
            value: headerValue,
            isCatch: headerHas
        });

        if (!heelerRuns[run.heelerId]) {
            heelerRuns[run.heelerId] = { name: run.heelerName, runs: [] };
        }
        heelerRuns[run.heelerId].runs.push({
            partner: run.headerName,
            value: heelerValue,
            isCatch: heelerHas
        });
    });

    let html = `
        <div class="mt-8">
            <h3 class="text-xl font-bold text-gray-800 mb-4">Individual Run Details</h3>

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <!-- Headers Details -->
                <div>
                    <h4 class="text-lg font-semibold text-blue-800 mb-3 flex items-center gap-2">
                        <span class="inline-block w-3 h-3 rounded-full bg-blue-600"></span>
                        Headers
                    </h4>
                    <div class="space-y-3">
                        ${stats.headers.map(header => {
                            const roperRuns = headerRuns[header.id];
                            if (!roperRuns) return '';

                            return `
                                <div class="bg-blue-50 p-4 rounded-lg border border-blue-200">
                                    <div class="font-semibold text-blue-900 mb-2">${app.escapeHtml(header.name)}</div>
                                    <div class="text-sm space-y-1">
                                        ${roperRuns.runs.map(run => `
                                            <div class="flex justify-between items-center py-1 border-b border-blue-100 last:border-0">
                                                <span class="text-gray-700">w/ ${app.escapeHtml(run.partner)}</span>
                                                <span class="font-mono ${run.isCatch ? 'text-green-600 font-semibold' : 'text-red-600'}">${run.isCatch ? cfg.formatRunValue(run.value) : cfg.labels.fail}</span>
                                            </div>
                                        `).join('')}
                                    </div>
                                    <div class="mt-3 pt-3 border-t border-blue-200 space-y-1">
                                        <div class="flex justify-between text-sm font-semibold">
                                            <span class="text-gray-700">${cfg.labels.success} / ${cfg.labels.fail}:</span>
                                            <span>${header.catches} / ${header.noTimes}</span>
                                        </div>
                                        <div class="flex justify-between text-sm font-semibold">
                                            <span class="text-gray-700">${cfg.labels.totalLong}:</span>
                                            <span class="text-blue-700">${header.catches > 0 ? cfg.formatTotal(cfg.getTotal(header)) : '—'}</span>
                                        </div>
                                        <div class="flex justify-between text-sm font-semibold">
                                            <span class="text-gray-700">${cfg.labels.avgLong}:</span>
                                            <span class="text-blue-700">${header.catches > 0 ? cfg.formatAvg(cfg.getAvg(header)) : '—'}</span>
                                        </div>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>

                <!-- Heelers Details -->
                <div>
                    <h4 class="text-lg font-semibold text-green-800 mb-3 flex items-center gap-2">
                        <span class="inline-block w-3 h-3 rounded-full bg-green-600"></span>
                        Heelers
                    </h4>
                    <div class="space-y-3">
                        ${stats.heelers.map(heeler => {
                            const roperRuns = heelerRuns[heeler.id];
                            if (!roperRuns) return '';

                            return `
                                <div class="bg-green-50 p-4 rounded-lg border border-green-200">
                                    <div class="font-semibold text-green-900 mb-2">${app.escapeHtml(heeler.name)}</div>
                                    <div class="text-sm space-y-1">
                                        ${roperRuns.runs.map(run => `
                                            <div class="flex justify-between items-center py-1 border-b border-green-100 last:border-0">
                                                <span class="text-gray-700">w/ ${app.escapeHtml(run.partner)}</span>
                                                <span class="font-mono ${run.isCatch ? 'text-green-600 font-semibold' : 'text-red-600'}">${run.isCatch ? cfg.formatRunValue(run.value) : cfg.labels.fail}</span>
                                            </div>
                                        `).join('')}
                                    </div>
                                    <div class="mt-3 pt-3 border-t border-green-200 space-y-1">
                                        <div class="flex justify-between text-sm font-semibold">
                                            <span class="text-gray-700">${cfg.labels.success} / ${cfg.labels.fail}:</span>
                                            <span>${heeler.catches} / ${heeler.noTimes}</span>
                                        </div>
                                        <div class="flex justify-between text-sm font-semibold">
                                            <span class="text-gray-700">${cfg.labels.totalLong}:</span>
                                            <span class="text-green-700">${heeler.catches > 0 ? cfg.formatTotal(cfg.getTotal(heeler)) : '—'}</span>
                                        </div>
                                        <div class="flex justify-between text-sm font-semibold">
                                            <span class="text-gray-700">${cfg.labels.avgLong}:</span>
                                            <span class="text-green-700">${heeler.catches > 0 ? cfg.formatAvg(cfg.getAvg(heeler)) : '—'}</span>
                                        </div>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </div>
        </div>
    `;

    return html;
}

/**
 * Export results to CSV file
 * @param {number} eventId - Event ID
 */
async function exportResultsToCSV(eventId) {
    try {
        const event = await dbHelpers.getEvent(eventId);
        const stats = await dbHelpers.getRoperStatistics(eventId);
        const runs = await dbHelpers.getRunsWithRopers(eventId);
        const cfg = buildScoringConfig(event);
        const isSeparatePoints = cfg.isPoints && event.pointsTracking === 'separate';

        const fmtNum = (v) => v == null ? 'N/A' : (Number.isInteger(v) ? `${v}` : v.toFixed(2));

        // Create CSV content
        let csv = '';

        // Event header
        csv += `Event: ${event.name}\n`;
        csv += `Date: ${app.formatDate(event.date)}\n`;
        csv += `Status: ${event.status === 'completed' ? 'Completed' : 'Active'}\n`;
        csv += `Scoring: ${cfg.isPoints ? `Points (${event.pointsTracking || 'together'})` : 'Time'}\n`;
        csv += `\n`;

        // Header Rankings
        const rankingHeader = cfg.isPoints
            ? `Rank,Name,Scored,No Score,Total Points,Avg Points,Best Points\n`
            : `Rank,Name,Catches,No Times,Total Time,Avg Time,Best Time\n`;

        csv += `HEADER RANKINGS\n`;
        csv += rankingHeader;
        stats.headers.forEach((header, index) => {
            csv += `${index + 1},`;
            csv += `"${header.name}",`;
            csv += `${header.catches},`;
            csv += `${header.noTimes},`;
            csv += `${header.catches > 0 ? fmtNum(cfg.getTotal(header)) : 'N/A'},`;
            csv += `${header.catches > 0 ? fmtNum(cfg.getAvg(header)) : 'N/A'},`;
            csv += `${fmtNum(cfg.getBest(header))}\n`;
        });
        csv += `\n`;

        // Heeler Rankings
        csv += `HEELER RANKINGS\n`;
        csv += rankingHeader;
        stats.heelers.forEach((heeler, index) => {
            csv += `${index + 1},`;
            csv += `"${heeler.name}",`;
            csv += `${heeler.catches},`;
            csv += `${heeler.noTimes},`;
            csv += `${heeler.catches > 0 ? fmtNum(cfg.getTotal(heeler)) : 'N/A'},`;
            csv += `${heeler.catches > 0 ? fmtNum(cfg.getAvg(heeler)) : 'N/A'},`;
            csv += `${fmtNum(cfg.getBest(heeler))}\n`;
        });
        csv += `\n`;

        // All Runs Detail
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
            csv += `"${run.headerName}",`;
            csv += `"${run.heelerName}",`;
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

/**
 * Mark event as completed
 * @param {number} eventId - Event ID
 */
async function markEventCompleted(eventId) {
    try {
        const confirmed = await app.confirm(
            'Mark this event as completed? This will prevent any further time entries or modifications.',
            'Complete Event'
        );

        if (!confirmed) return;

        await dbHelpers.updateEvent(eventId, { status: 'completed' });

        app.showNotification('Event marked as completed!', 'success');

        // Refresh the display
        await displayResults(eventId);

        // Update home page stats
        if (typeof updateStats === 'function') {
            updateStats();
        }
    } catch (error) {
        console.error('Error marking event as completed:', error);
        app.showNotification('Error updating event status', 'error');
    }
}

/**
 * Mark event as active
 * @param {number} eventId - Event ID
 */
async function markEventActive(eventId) {
    try {
        const confirmed = await app.confirm(
            'Reactivate this event? You will be able to record times and make modifications again.',
            'Reactivate Event'
        );

        if (!confirmed) return;

        await dbHelpers.updateEvent(eventId, { status: 'active' });

        app.showNotification('Event reactivated!', 'success');

        // Refresh the display
        await displayResults(eventId);

        // Update home page stats
        if (typeof updateStats === 'function') {
            updateStats();
        }
    } catch (error) {
        console.error('Error reactivating event:', error);
        app.showNotification('Error updating event status', 'error');
    }
}

/**
 * Navigate to Record Times page with event pre-selected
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

// Set up event listener
document.getElementById('results-event-select').addEventListener('change', handleResultsEventChange);

// Listen for page load events
window.addEventListener('pageload', (e) => {
    if (e.detail.page === 'results') {
        loadResultsPage();
    }
});

console.log('Results page script loaded');
