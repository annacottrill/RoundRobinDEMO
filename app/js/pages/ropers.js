/**
 * Manage Ropers Page JavaScript
 * Handles adding, editing, and deleting ropers
 */

/**
 * Escape text for safe use in HTML, so names like O'Brien or "Tex" <Jr> display as typed
 * and can't break the markup.
 * @param {string} text
 */
function escapeHtml(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Load and display all ropers
 */
async function loadRopersPage() {
    try {
        // Reset page state
        document.getElementById('add-roper-form').reset();

        // Hide edit form if visible
        document.getElementById('edit-roper-section').classList.add('hidden');

        // Clear search field
        const searchField = document.getElementById('ropers-search');
        if (searchField) searchField.value = '';

        await displayRopers();
    } catch (error) {
        console.error('Error loading ropers page:', error);
        app.showNotification('Error loading ropers', 'error');
    }
}

/**
 * Display all ropers in the list
 * @param {string} searchTerm - Optional search term to filter ropers
 */
async function displayRopers(searchTerm = '') {
    try {
        const ropers = await dbHelpers.getAllRopers();
        const ropersList = document.getElementById('ropers-list');
        const countElement = document.getElementById('ropers-count');
        const plural = (n) => `${n} ${n === 1 ? 'roper' : 'ropers'}`;

        if (ropers.length === 0) {
            if (countElement) countElement.textContent = '';
            ropersList.innerHTML = `
                <div class="rr-empty-state mt-2">
                    <div class="mx-auto mb-3 w-12 h-12 rounded-full bg-brand-pale text-brand-teal flex items-center justify-center">
                        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"></path>
                        </svg>
                    </div>
                    <h3 class="text-lg font-bold text-brand-petrol">No ropers added yet</h3>
                    <p class="text-gray-600 mt-1">Use the form above to add your first roper.</p>
                </div>`;
            return;
        }

        // Filter ropers by search term
        const filteredRopers = searchTerm
            ? ropers.filter(r => r.name.toLowerCase().includes(searchTerm.toLowerCase()))
            : ropers;

        // Sort ropers by name
        filteredRopers.sort((a, b) => a.name.localeCompare(b.name));

        if (countElement) {
            countElement.textContent = searchTerm
                ? `${filteredRopers.length} of ${plural(ropers.length)}`
                : plural(ropers.length);
        }

        if (filteredRopers.length === 0) {
            ropersList.innerHTML = '<p class="py-6 text-center text-gray-600">No ropers match your search.</p>';
            return;
        }

        ropersList.innerHTML = filteredRopers.map(roper => {
            const name = escapeHtml(roper.name);
            const positionLabel = roper.position.charAt(0).toUpperCase() + roper.position.slice(1);
            return `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
                <div class="min-w-0">
                    <div class="flex items-center gap-2 flex-wrap">
                        <h4 class="font-semibold text-brand-petrol break-words">${name}</h4>
                        <span class="rr-badge ${roper.position === 'heeler' ? 'rr-badge-heeler' : 'rr-badge-header'}">${positionLabel}</span>
                    </div>
                    <p class="text-sm text-gray-600 mt-0.5">Skill Level: ${roper.skillLevel}/10</p>
                </div>
                <div class="flex gap-2 shrink-0">
                    <button type="button" onclick="editRoper(${roper.id})" aria-label="Edit ${name}"
                            class="rr-btn rr-btn-sm rr-btn-outline flex-1 sm:flex-none">
                        Edit
                    </button>
                    <button type="button" onclick="deleteRoper(${roper.id})" aria-label="Delete ${name}"
                            class="rr-btn rr-btn-sm rr-btn-danger-outline flex-1 sm:flex-none">
                        Delete
                    </button>
                </div>
            </div>`;
        }).join('');
    } catch (error) {
        console.error('Error displaying ropers:', error);
    }
}

/**
 * Handle add roper form submission
 */
async function handleAddRoper(e) {
    e.preventDefault();

    try {
        const name = document.getElementById('roper-name').value.trim();
        const position = document.getElementById('roper-position').value;
        const skillLevel = parseInt(document.getElementById('roper-skill').value);

        if (!name || !position) {
            app.showNotification('Please fill in all fields', 'error');
            return;
        }

        // Check for duplicate name in the same position
        const existingRopers = await dbHelpers.getAllRopers();
        const duplicate = existingRopers.find(r =>
            r.name.toLowerCase() === name.toLowerCase() &&
            r.position === position
        );

        if (duplicate) {
            app.showNotification(`A ${position} named "${name}" already exists!`, 'error');
            return;
        }

        // Add roper to database
        await dbHelpers.addRoper({
            name: name,
            position: position,
            skillLevel: skillLevel
        });

        app.showNotification(`${name} added successfully!`, 'success');

        // Reset form
        e.target.reset();
        document.getElementById('roper-skill').value = 5;

        // Refresh the list
        await displayRopers();

        // Update home page stats
        updateStats();
    } catch (error) {
        console.error('Error adding roper:', error);
        app.showNotification('Error adding roper', 'error');
    }
}

/**
 * Edit a roper - shows edit form
 * @param {number} id - Roper ID
 */
async function editRoper(id) {
    try {
        const roper = await dbHelpers.getRoper(id);
        if (!roper) return;

        // Show edit form section
        const editSection = document.getElementById('edit-roper-section');
        editSection.classList.remove('hidden');

        // Populate form with current values
        document.getElementById('edit-roper-id').value = roper.id;
        document.getElementById('edit-roper-name').value = roper.name;
        document.getElementById('edit-roper-position').value = roper.position;
        document.getElementById('edit-roper-skill').value = roper.skillLevel;

        // Scroll to edit form
        editSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
        console.error('Error loading roper for edit:', error);
        app.showNotification('Error loading roper', 'error');
    }
}

/**
 * Cancel editing and hide the edit form
 */
function cancelEditRoper() {
    const editSection = document.getElementById('edit-roper-section');
    editSection.classList.add('hidden');
    document.getElementById('edit-roper-form').reset();
}

/**
 * Handle edit roper form submission
 */
async function handleEditRoper(e) {
    e.preventDefault();

    try {
        const id = parseInt(document.getElementById('edit-roper-id').value);
        const name = document.getElementById('edit-roper-name').value.trim();
        const position = document.getElementById('edit-roper-position').value;
        const skillLevel = parseInt(document.getElementById('edit-roper-skill').value);

        if (!name || !position) {
            app.showNotification('Please fill in all fields', 'error');
            return;
        }

        // Check for duplicate name in the same position (excluding current roper)
        const existingRopers = await dbHelpers.getAllRopers();
        const duplicate = existingRopers.find(r =>
            r.id !== id &&
            r.name.toLowerCase() === name.toLowerCase() &&
            r.position === position
        );

        if (duplicate) {
            app.showNotification(`A ${position} named "${name}" already exists!`, 'error');
            return;
        }

        await dbHelpers.updateRoper(id, {
            name: name,
            position: position,
            skillLevel: skillLevel
        });

        app.showNotification('Roper updated successfully!', 'success');

        // Hide edit form and refresh list
        cancelEditRoper();
        await displayRopers();
    } catch (error) {
        console.error('Error editing roper:', error);
        app.showNotification('Error updating roper', 'error');
    }
}

/**
 * Delete a roper
 * @param {number} id - Roper ID (the name is looked up, so names with quotes are safe)
 */
async function deleteRoper(id) {
    try {
        const roper = await dbHelpers.getRoper(id);
        if (!roper) return;
        const name = roper.name;

        // Check if roper is used in any events
        const usageInfo = await dbHelpers.isRoperUsedInEvents(id);

        let confirmMessage;
        if (usageInfo.isUsed) {
            const eventText = usageInfo.eventCount === 1 ? 'event' : 'events';
            confirmMessage = `${name} is in ${usageInfo.eventCount} ${eventText}. They will be hidden from active lists but their data will be preserved in events. Are you sure you want to delete ${name}?`;
        } else {
            confirmMessage = `Are you sure you want to delete ${name}?`;
        }

        const confirmed = await app.confirm(confirmMessage, 'Delete Roper');
        if (!confirmed) return;

        await dbHelpers.deleteRoper(id);

        app.showNotification(`${name} deleted successfully`, 'success');

        // Refresh the list
        await displayRopers();

        // Update home page stats
        updateStats();
    } catch (error) {
        console.error('Error deleting roper:', error);
        app.showNotification('Error deleting roper', 'error');
    }
}

// Set up form submission handlers
document.getElementById('add-roper-form').addEventListener('submit', handleAddRoper);
document.getElementById('edit-roper-form').addEventListener('submit', handleEditRoper);

// Set up search handler
document.getElementById('ropers-search').addEventListener('input', (e) => {
    displayRopers(e.target.value);
});

// Listen for page load events
window.addEventListener('pageload', (e) => {
    if (e.detail.page === 'ropers') {
        loadRopersPage();
    }
});

// Export functions to global scope
window.editRoper = editRoper;
window.deleteRoper = deleteRoper;
window.cancelEditRoper = cancelEditRoper;

console.log('Ropers page script loaded');
