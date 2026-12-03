/**
 * Main Application Entry Point
 *
 * Initializes the app, sets up global functionality,
 * and manages online/offline status
 */

const app = {
    /**
     * Initialize the application
     */
    async init() {
        console.log('Initializing Round Robin Roping App...');

        // Set up online/offline status monitoring
        this.setupOnlineStatus();

        // Set up global error handling
        this.setupErrorHandling();

        // Load initial data and ensure DB is ready
        await this.loadInitialData();

        // Update storage display
        await this.updateStorageDisplay();

        // Initialize router after DB is ready
        router.init();

        console.log('App initialized successfully');
    },

    /**
     * Set up online/offline status indicator
     */
    setupOnlineStatus() {
        const updateOnlineStatus = () => {
            const statusPill = document.getElementById('connection-status');
            const statusDot = document.getElementById('online-status');
            const statusText = document.getElementById('status-text');

            // Offline is amber, not red: the app keeps working and saving on this device.
            if (navigator.onLine) {
                statusDot.classList.remove('bg-amber-500');
                statusDot.classList.add('bg-green-500');
                statusText.textContent = 'Online';
                if (statusPill) {
                    statusPill.dataset.state = 'online';
                    statusPill.title = 'Connected to the internet';
                }
            } else {
                statusDot.classList.remove('bg-green-500');
                statusDot.classList.add('bg-amber-500');
                statusText.textContent = 'Offline';
                if (statusPill) {
                    statusPill.dataset.state = 'offline';
                    statusPill.title = 'Working offline. Everything is still saved on this device.';
                }
            }
        };

        // Initial status
        updateOnlineStatus();

        // Listen for changes
        window.addEventListener('online', updateOnlineStatus);
        window.addEventListener('offline', updateOnlineStatus);
    },

    /**
     * Set up global error handling
     */
    setupErrorHandling() {
        window.addEventListener('error', (event) => {
            console.error('Global error:', event.error);
            this.showNotification('An error occurred. Please try again.', 'error');
        });

        window.addEventListener('unhandledrejection', (event) => {
            console.error('Unhandled promise rejection:', event.reason);
            this.showNotification('An error occurred. Please try again.', 'error');
        });
    },

    /**
     * Load initial data and update dashboard
     */
    async loadInitialData() {
        try {
            // Make test queries to ensure database is ready and migrations are complete
            // Dexie will automatically open the database on first query
            await db.ropers.count();
            await db.events.count();
            await db.runs.count();

            console.log('Database ready, initial data loaded');
        } catch (error) {
            console.error('Error loading initial data:', error);
        }
    },

    /**
     * Show a notification message to the user
     * @param {string} message - Message to display
     * @param {string} type - Type of notification ('success', 'error', 'info')
     */
    showNotification(message, type = 'info') {
        // Create notification element
        const notification = document.createElement('div');
        notification.className = `fixed top-20 right-4 z-50 px-6 py-3 rounded-lg shadow-lg text-white transform transition-all duration-300 translate-x-full`;

        // Set color based on type
        if (type === 'success') {
            notification.classList.add('bg-green-600');
        } else if (type === 'error') {
            notification.classList.add('bg-red-600');
        } else {
            notification.classList.add('bg-brand-teal');
        }

        notification.textContent = message;

        // Add to DOM
        document.body.appendChild(notification);

        // Slide in
        setTimeout(() => {
            notification.classList.remove('translate-x-full');
        }, 10);

        // Remove after 3 seconds
        setTimeout(() => {
            notification.classList.add('translate-x-full');
            setTimeout(() => {
                notification.remove();
            }, 300);
        }, 3000);
    },

    // Selections to apply once a page has filled its event dropdown (see navigateAndSelect)
    pendingSelections: {},

    /**
     * Go to a page and select an event in its dropdown once the page has loaded its options.
     * Replaces fixed setTimeout delays, which failed when a page loaded slowly.
     * @param {string} page - Route, e.g. 'record' or 'results'
     * @param {string} selectId - The page's event <select> id
     * @param {number|string} value - Event ID to select
     */
    navigateAndSelect(page, selectId, value) {
        this.pendingSelections[selectId] = String(value);
        if (window.router && router.currentPage === page) {
            // Already there: the page won't reload, so apply now
            this.applyPendingSelection(selectId);
        } else {
            router.navigate(page);
        }
    },

    /**
     * Called by a page after it fills its event dropdown. Selects the pending event (if any and if
     * it is in the list) and fires 'change' so the page shows it.
     * @param {string} selectId
     * @returns {boolean} whether a selection was applied
     */
    applyPendingSelection(selectId) {
        const value = this.pendingSelections[selectId];
        if (value === undefined) return false;
        delete this.pendingSelections[selectId];
        const select = document.getElementById(selectId);
        if (!select || !select.querySelector(`option[value="${value}"]`)) return false;
        select.value = value;
        select.dispatchEvent(new Event('change'));
        return true;
    },

    /**
     * Recording progress of an event: total runs, recorded (NT/NS count), outstanding, and pending reruns.
     * @param {number} eventId
     */
    async getEventProgress(eventId) {
        const runs = await dbHelpers.getRunsByEvent(eventId);
        const recorded = runs.filter(r => r.completed).length;
        return {
            total: runs.length,
            recorded,
            outstanding: runs.length - recorded,
            reruns: runs.filter(r => !r.completed && r.isRerun).length
        };
    },

    /**
     * Wording for completing an event while runs are outstanding (correct singular/plural; the
     * rerun part is left out when there are none).
     * @param {{ total, recorded, outstanding, reruns }} progress
     */
    earlyCompletionMessage({ total, recorded, outstanding, reruns }) {
        const recordedText = `${recorded} of ${total} ${total === 1 ? 'run has' : 'runs have'} been recorded.`;
        const outstandingText = `There ${outstanding === 1 ? 'is' : 'are'} ${outstanding} outstanding ${outstanding === 1 ? 'run' : 'runs'}`
            + (reruns > 0 ? `, including ${reruns} pending ${reruns === 1 ? 'rerun' : 'reruns'}` : '') + '.';
        return `${recordedText} ${outstandingText}\n\n`
            + 'Completing this event now will finalize the results using only the recorded runs. '
            + 'Outstanding runs will remain unrecorded, and further scoring changes will require reopening the event.\n\n'
            + 'Are you sure you want to complete this event early?';
    },

    /**
     * Complete an event (shared by View Results and Manage Events).
     * All runs recorded: the normal confirmation. Runs outstanding: a stronger "Complete Event Early?"
     * confirmation with the counts. Outstanding runs are left exactly as they are (never turned into
     * NT/NS or zero), and results are not recalculated.
     * @param {number} eventId
     * @returns {Promise<boolean>} whether the event was completed
     */
    async completeEvent(eventId) {
        const progress = await this.getEventProgress(eventId);
        const confirmed = progress.outstanding === 0
            ? await this.confirm(
                'All runs have been recorded. Completing this event will finalize the results and prevent further scoring changes unless the event is reopened.',
                'Complete Event?',
                { confirmLabel: 'Complete Event', cancelLabel: 'Cancel' })
            : await this.confirm(
                this.earlyCompletionMessage(progress),
                'Complete Event Early?',
                { confirmLabel: 'Complete Event Early', cancelLabel: 'Cancel', destructive: true });
        if (!confirmed) return false;

        await dbHelpers.updateEvent(eventId, { status: 'completed' });
        this.showNotification(progress.outstanding === 0 ? 'Event marked as completed!' : 'Event completed early', 'success');
        if (typeof updateStats === 'function') updateStats();
        return true;
    },

    /**
     * Reactivate (reopen) a completed event so recording can resume (shared by both pages).
     * @param {number} eventId
     * @returns {Promise<boolean>} whether the event was reactivated
     */
    async reactivateEvent(eventId) {
        const confirmed = await this.confirm(
            'Reactivate this event? You will be able to record runs and make changes again.',
            'Reactivate Event?',
            { confirmLabel: 'Reactivate Event', cancelLabel: 'Cancel' });
        if (!confirmed) return false;

        await dbHelpers.updateEvent(eventId, { status: 'active' });
        this.showNotification('Event reactivated!', 'success');
        if (typeof updateStats === 'function') updateStats();
        return true;
    },

    /**
     * Escape text for safe use in HTML (names can contain quotes or < >)
     * @param {*} text
     * @returns {string}
     */
    escapeHtml(text) {
        return String(text ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    /**
     * Open a dialog: shows it, moves focus inside, keeps Tab within it, closes on Escape,
     * and returns focus to whatever was focused before when it closes (see closeDialog).
     * @param {HTMLElement} modal - The backdrop element (with the `hidden` class when closed)
     * @param {Object} [options]
     * @param {HTMLElement} [options.initialFocus] - Element to focus first (defaults to the first focusable)
     * @param {Function} [options.onEscape] - Called when Escape is pressed
     */
    openDialog(modal, { initialFocus, onEscape } = {}) {
        if (modal._closeDialog) this.closeDialog(modal);
        const previouslyFocused = document.activeElement;
        const focusables = () => Array.from(modal.querySelectorAll(
            'button, [href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])'
        )).filter(el => !el.disabled && el.offsetParent !== null);

        const onKeydown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                if (onEscape) onEscape();
            } else if (e.key === 'Tab') {
                const items = focusables();
                if (items.length === 0) return;
                const first = items[0];
                const last = items[items.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };

        modal.classList.remove('hidden');
        modal.addEventListener('keydown', onKeydown);
        const target = initialFocus || focusables()[0];
        if (target) target.focus();

        modal._closeDialog = () => {
            modal.removeEventListener('keydown', onKeydown);
            modal.classList.add('hidden');
            if (previouslyFocused && document.contains(previouslyFocused) && previouslyFocused.focus) {
                previouslyFocused.focus();
            }
        };
    },

    /**
     * Close a dialog opened with openDialog
     * @param {HTMLElement} modal
     */
    closeDialog(modal) {
        const close = modal._closeDialog;
        modal._closeDialog = null;
        if (close) {
            close();
        } else {
            modal.classList.add('hidden');
        }
    },

    /**
     * Show a confirmation dialog
     * @param {string} message - Message to display
     * @param {string} title - Dialog title (default 'Confirm Action')
     * @param {Object} [options]
     * @param {string} [options.confirmLabel='Confirm'] - Text for the confirm button
     * @param {string} [options.cancelLabel='Cancel'] - Text for the cancel button
     * @param {boolean} [options.destructive=false] - Red confirm button, and focus starts on Cancel
     * @returns {Promise<boolean>} - Resolves true if confirmed, false if cancelled
     */
    async confirm(message, title = 'Confirm Action', { confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive = false } = {}) {
        return new Promise((resolve) => {
            const modal = document.getElementById('confirm-modal');
            const modalTitle = document.getElementById('confirm-modal-title');
            const modalMessage = document.getElementById('confirm-modal-message');
            const confirmBtn = document.getElementById('confirm-modal-confirm');
            const cancelBtn = document.getElementById('confirm-modal-cancel');

            // Set message, title and button labels
            modalTitle.textContent = title;
            modalMessage.textContent = message;
            confirmBtn.textContent = confirmLabel;
            cancelBtn.textContent = cancelLabel;
            confirmBtn.classList.toggle('rr-btn-danger', destructive);
            confirmBtn.classList.toggle('rr-btn-primary', !destructive);

            const finish = (result) => {
                cleanup();
                resolve(result);
            };
            const handleConfirm = () => finish(true);
            const handleCancel = () => finish(false);

            // Handle backdrop click (clicking outside the modal)
            const handleBackdropClick = (e) => {
                if (e.target === modal) {
                    handleCancel();
                }
            };

            // Cleanup function to remove listeners and hide modal
            const cleanup = () => {
                confirmBtn.removeEventListener('click', handleConfirm);
                cancelBtn.removeEventListener('click', handleCancel);
                modal.removeEventListener('click', handleBackdropClick);
                this.closeDialog(modal);
            };

            // Add event listeners
            confirmBtn.addEventListener('click', handleConfirm);
            cancelBtn.addEventListener('click', handleCancel);
            modal.addEventListener('click', handleBackdropClick);

            // Show modal; Escape cancels. Destructive actions start focus on the safe choice.
            this.openDialog(modal, { initialFocus: destructive ? cancelBtn : confirmBtn, onEscape: handleCancel });
        });
    },

    /**
     * Format time for display
     * @param {number} seconds - Time in seconds
     * @returns {string} - Formatted time string (e.g., "5.43")
     */
    formatTime(seconds) {
        if (seconds === null || seconds === undefined) {
            return 'N/A';
        }
        return seconds.toFixed(2);
    },

    /**
     * Format date for display
     * @param {Date|string} date - Date to format
     * @returns {string} - Formatted date string
     */
    formatDate(date) {
        if (!date) return 'N/A';
        // Date-only strings ("YYYY-MM-DD") must be parsed as local time; new Date(str)
        // treats them as UTC midnight, which shows the previous day west of UTC.
        const d = (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date))
            ? this.parseLocalDate(date)
            : new Date(date);
        return d.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });
    },

    /**
     * Get today's date in YYYY-MM-DD format
     * @returns {string} - Today's date
     */
    getTodayDate() {
        const today = new Date();
        const year = today.getFullYear();
        const month = String(today.getMonth() + 1).padStart(2, '0');
        const day = String(today.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    },

    /**
     * Parse a YYYY-MM-DD date string to a Date object in local timezone
     * Avoids timezone conversion issues when parsing date strings
     * @param {string} dateString - Date in YYYY-MM-DD format
     * @returns {Date} - Date object at midnight local time
     */
    parseLocalDate(dateString) {
        const [year, month, day] = dateString.split('-').map(num => parseInt(num, 10));
        return new Date(year, month - 1, day);
    },

    /**
     * Generate round robin pairings with predictable rotation
     * Each header ropes with each heeler exactly once
     * Headers go in the same order every round
     * Heelers rotate through the list in a predictable pattern
     *
     * Example with 3 headers (H1, H2, H3) and 3 heelers (L1, L2, L3):
     * Round 1: H1-L1, H2-L2, H3-L3
     * Round 2: H1-L2, H2-L3, H3-L1
     * Round 3: H1-L3, H2-L1, H3-L2
     *
     * @param {Array} headers - Array of header ropers (already sorted)
     * @param {Array} heelers - Array of heeler ropers (already sorted)
     * @returns {Array} - Array of pairings [{headerId, heelerId, round}]
     */
    generateRoundRobinPairings(headers, heelers) {
        const pairings = [];
        const numHeaders = headers.length;
        const numHeelers = heelers.length;
        let runNumber = 1;

        // We need enough rounds so each header ropes with each heeler once
        const numRounds = numHeelers;

        // For each round
        for (let round = 0; round < numRounds; round++) {
            // For each header position
            for (let headerIndex = 0; headerIndex < numHeaders; headerIndex++) {
                // Calculate which heeler this header pairs with
                // Rotate heelers: each round, shift the starting position
                const heelerIndex = (headerIndex + round) % numHeelers;

                pairings.push({
                    headerId: headers[headerIndex].id,
                    heelerId: heelers[heelerIndex].id,
                    round: runNumber
                });

                runNumber++;
            }
        }

        return pairings;
    },

    /**
     * Shuffle array (for randomizing pairings if needed)
     * @param {Array} array - Array to shuffle
     * @returns {Array} - Shuffled array
     */
    shuffleArray(array) {
        const shuffled = [...array];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    },

    /**
     * Clear all data from the database
     */
    async clearAllData() {
        try {
            await db.ropers.clear();
            await db.events.clear();
            await db.runs.clear();

            this.showNotification('All data has been cleared', 'success');

            // Reload the current page to show empty state
            const currentPage = document.querySelector('.page.active').id.replace('page-', '');
            window.dispatchEvent(new CustomEvent('pageload', { detail: { page: currentPage } }));

            // Navigate to home
            setTimeout(() => {
                router.navigate('home');
            }, 500);
        } catch (error) {
            console.error('Error clearing data:', error);
            this.showNotification('Error clearing data', 'error');
        }
    },

    /**
     * Get storage usage information using Storage API
     * @returns {Promise<Object>} - Object with usage, quota, and percentage
     */
    async getStorageInfo() {
        try {
            if ('storage' in navigator && 'estimate' in navigator.storage) {
                const estimate = await navigator.storage.estimate();
                const usage = estimate.usage || 0;
                const quota = estimate.quota || 0;
                const percentUsed = quota > 0 ? (usage / quota * 100) : 0;

                return {
                    usage: usage,
                    quota: quota,
                    percentUsed: percentUsed,
                    usageFormatted: this.formatBytes(usage),
                    quotaFormatted: this.formatBytes(quota),
                    percentFormatted: percentUsed.toFixed(2) + '%'
                };
            } else {
                // Storage API not supported
                return {
                    usage: 0,
                    quota: 0,
                    percentUsed: 0,
                    usageFormatted: 'Unknown',
                    quotaFormatted: 'Unknown',
                    percentFormatted: 'N/A',
                    unsupported: true
                };
            }
        } catch (error) {
            console.error('Error getting storage info:', error);
            return {
                usage: 0,
                quota: 0,
                percentUsed: 0,
                usageFormatted: 'Error',
                quotaFormatted: 'Error',
                percentFormatted: 'N/A',
                error: true
            };
        }
    },

    /**
     * Format bytes to human-readable string
     * @param {number} bytes - Number of bytes
     * @returns {string} - Formatted string (e.g., "2.5 MB")
     */
    formatBytes(bytes) {
        if (bytes === 0) return '0 B';
        if (!bytes || isNaN(bytes)) return 'N/A';

        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));

        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    },

    /**
     * Update storage display in footer
     */
    async updateStorageDisplay() {
        const storageInfo = await this.getStorageInfo();
        const storageElement = document.getElementById('storage-info');

        if (storageElement) {
            if (storageInfo.unsupported) {
                storageElement.textContent = 'Database storage: Not available';
            } else if (storageInfo.error) {
                storageElement.textContent = 'Database storage: Error';
            } else {
                // Show as "X / Y (Z%)" for context
                storageElement.textContent = `Database storage: ${storageInfo.usageFormatted} / ${storageInfo.quotaFormatted} (${storageInfo.percentFormatted})`;

                // Show warning if storage is over 80%
                if (storageInfo.percentUsed > 80) {
                    storageElement.classList.add('text-amber-700', 'font-semibold');
                } else {
                    storageElement.classList.remove('text-amber-700', 'font-semibold');
                }
            }
        }
    }
};

// Initialize app when DOM is ready and all scripts are loaded
function initializeApp() {
    app.init().catch(err => console.error('Error during app initialization:', err));
}

// Check if we're already loaded
if (document.readyState === 'complete') {
    // Use setTimeout to ensure all inline scripts have executed
    setTimeout(initializeApp, 0);
} else if (document.readyState === 'interactive') {
    window.addEventListener('load', initializeApp);
} else {
    window.addEventListener('load', initializeApp);
}

// Export app
window.app = app;

/**
 * Show the clear data modal
 */
function showClearDataModal() {
    const modal = document.getElementById('clear-data-modal');
    const input = document.getElementById('clear-data-confirm-input');
    const confirmBtn = document.getElementById('clear-data-modal-confirm');
    const error = document.getElementById('clear-data-error');

    // Reset modal state
    input.value = '';
    confirmBtn.disabled = true;
    error.classList.add('hidden');

    // Show modal
    modal.classList.remove('hidden');

    // Focus input
    setTimeout(() => input.focus(), 100);
}

/**
 * Hide the clear data modal
 */
function hideClearDataModal() {
    const modal = document.getElementById('clear-data-modal');
    const input = document.getElementById('clear-data-confirm-input');
    const error = document.getElementById('clear-data-error');

    modal.classList.add('hidden');
    input.value = '';
    error.classList.add('hidden');
}

/**
 * Handle the clear data confirmation
 */
async function handleClearDataConfirm() {
    const input = document.getElementById('clear-data-confirm-input');
    const error = document.getElementById('clear-data-error');

    if (input.value === 'DELETE') {
        hideClearDataModal();
        await app.clearAllData();
    } else {
        error.classList.remove('hidden');
        input.focus();
        input.select();
    }
}

// Set up modal event listeners
document.addEventListener('DOMContentLoaded', () => {
    const modal = document.getElementById('clear-data-modal');
    const input = document.getElementById('clear-data-confirm-input');
    const confirmBtn = document.getElementById('clear-data-modal-confirm');
    const cancelBtn = document.getElementById('clear-data-modal-cancel');

    // Enable/disable confirm button based on input
    input.addEventListener('input', () => {
        confirmBtn.disabled = input.value !== 'DELETE';
    });

    // Handle confirm button click
    confirmBtn.addEventListener('click', handleClearDataConfirm);

    // Handle cancel button click
    cancelBtn.addEventListener('click', hideClearDataModal);

    // Handle Enter key in input
    input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter' && input.value === 'DELETE') {
            handleClearDataConfirm();
        }
    });

    // Close modal when clicking outside
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            hideClearDataModal();
        }
    });
});

// Export functions to global scope
window.showClearDataModal = showClearDataModal;
window.hideClearDataModal = hideClearDataModal;
