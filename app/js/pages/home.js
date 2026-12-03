/**
 * Home Page JavaScript
 * Handles the dashboard/home page functionality
 */

/**
 * Load and display home page data
 */
async function loadHomePage() {
    try {
        // Update statistics
        await updateStats();

        // Load recent events
        await loadRecentEvents();
    } catch (error) {
        console.error('Error loading home page:', error);
        app.showNotification('Error loading dashboard data', 'error');
    }
}

/**
 * Update dashboard statistics
 */
async function updateStats() {
    try {
        const stats = await dbHelpers.getStats();

        const ropersStat = document.getElementById('stat-ropers');
        const eventsStat = document.getElementById('stat-events');
        const runsStat = document.getElementById('stat-runs');

        if (ropersStat) {
            ropersStat.textContent = stats.ropers;
        }
        if (eventsStat) {
            eventsStat.textContent = stats.events;
        }
        if (runsStat) {
            runsStat.textContent = stats.runs;
        }

        // Refresh the database storage readout in the footer
        await app.updateStorageDisplay();
    } catch (error) {
        console.error('Error updating stats:', error);
    }
}

/**
 * Empty state for Recent Events: a clear starting point for new users (create an event).
 */
function renderGettingStarted() {
    const primary = 'inline-flex items-center justify-center bg-brand-teal hover:bg-brand-teal-dark text-white font-semibold py-2.5 px-5 rounded-lg transition-colors';
    const secondary = 'inline-flex items-center justify-center border border-brand-teal text-brand-teal hover:bg-brand-pale font-semibold py-2.5 px-5 rounded-lg transition-colors';
    const step = (n, text) => `
        <li class="flex items-center gap-2">
            <span class="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 bg-brand-pale text-brand-petrol">${n}</span>
            <span class="text-brand-petrol font-medium">${text}</span>
        </li>`;

    return `
        <div class="rounded-lg border-2 border-dashed border-brand-border bg-brand-white px-4 py-8 text-center">
            <div class="mx-auto mb-3 w-12 h-12 rounded-full bg-brand-pale text-brand-teal flex items-center justify-center">
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path>
                </svg>
            </div>
            <h4 class="text-lg font-bold text-brand-petrol">No events yet</h4>
            <p class="text-gray-600 mt-1 mb-5 max-w-md mx-auto">Get your first round robin set up in a few minutes.</p>
            <ol class="inline-flex flex-col sm:flex-row gap-3 sm:gap-6 text-sm text-left mb-6">
                ${step(1, 'Create an event')}
                ${step(2, 'Record runs')}
                ${step(3, 'See results')}
            </ol>
            <div class="flex flex-col sm:flex-row gap-3 justify-center">
                <button type="button" onclick="router.navigate('events')" class="${primary}">Create Event</button>
                <button type="button" onclick="router.navigate('help')" class="${secondary}">How It Works</button>
            </div>
        </div>`;
}

/**
 * Load and display recent events
 */
async function loadRecentEvents() {
    try {
        const events = await dbHelpers.getAllEvents();
        const recentEventsContainer = document.getElementById('recent-events');

        if (events.length === 0) {
            recentEventsContainer.innerHTML = renderGettingStarted();
            return;
        }

        // Show only the 5 most recent events
        const recentEvents = events.slice(0, 5);

        recentEventsContainer.innerHTML = recentEvents.map(event => `
            <div class="p-3 rounded-lg border border-brand-border hover:border-brand-teal hover:bg-brand-white cursor-pointer transition-colors"
                 onclick="router.navigate('results'); setTimeout(() => { document.getElementById('results-event-select').value = ${event.id}; document.getElementById('results-event-select').dispatchEvent(new Event('change')); }, 100);">
                <div class="flex justify-between items-center">
                    <div>
                        <h4 class="font-semibold text-brand-petrol">${event.name}</h4>
                        <p class="text-sm text-gray-600">${app.formatDate(event.date)}</p>
                    </div>
                    <div class="text-right">
                        <span class="inline-block px-3 py-1 rounded-full text-sm font-medium ${
                            event.status === 'completed' ? 'bg-green-100 text-green-800' : 'bg-brand-pale text-brand-petrol'
                        }">
                            ${event.status === 'completed' ? 'Completed' : 'Active'}
                        </span>
                    </div>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error loading recent events:', error);
    }
}

// Listen for page load events
window.addEventListener('pageload', (e) => {
    if (e.detail.page === 'home') {
        loadHomePage();
    }
});

// Export functions so they can be called from other pages and the router
window.loadHomePage = loadHomePage;
window.updateStats = updateStats;
