/**
 * App mode: Round Robin or Goat Roping.
 * The mode follows the page being shown (goat pages start with "goat-"), so links, the back button
 * and bookmarks always land in the right app. The last mode used is remembered on this device.
 */
(function () {
    const KEY = 'roping-app-mode';
    const MODES = {
        roundrobin: { home: 'home', sidebarTitle: 'Round Robin', mobileTitle: 'Round Robin', desktopTitle: 'Team Roping Round Robin' },
        goat: { home: 'goat-home', sidebarTitle: 'Goat Roping', mobileTitle: 'Goat Roping', desktopTitle: 'Goat Roping' }
    };

    const appMode = {
        current: null,

        saved() {
            try { return localStorage.getItem(KEY) === 'goat' ? 'goat' : 'roundrobin'; } catch { return 'roundrobin'; }
        },

        forPage(page) {
            return page && page.startsWith('goat-') ? 'goat' : 'roundrobin';
        },

        homePage(mode = this.saved()) {
            return MODES[mode].home;
        },

        /** Show the nav, titles and switch state for a mode. */
        apply(mode) {
            this.current = mode;
            try { localStorage.setItem(KEY, mode); } catch { /* private mode: just don't remember */ }
            const m = MODES[mode];
            document.querySelectorAll('[data-mode-nav]').forEach(el => {
                el.classList.toggle('hidden', el.dataset.modeNav !== mode);
            });
            document.querySelectorAll('[data-mode-title]').forEach(el => {
                el.textContent = m[`${el.dataset.modeTitle}Title`];
            });
            document.querySelectorAll('[data-mode-home]').forEach(el => {
                el.setAttribute('href', `#${m.home}`);
            });
            document.querySelectorAll('.mode-switch-btn').forEach(btn => {
                const on = btn.dataset.mode === mode;
                btn.setAttribute('aria-pressed', String(on));
                btn.classList.toggle('bg-white', on);
                btn.classList.toggle('text-blue-800', on);
                btn.classList.toggle('text-white', !on);
                btn.classList.toggle('hover:bg-white/20', !on);
            });
            document.body.dataset.appMode = mode;
            document.title = mode === 'goat' ? 'Goat Roping' : 'Round Robin Roping';
        },

        switchTo(mode) {
            if (mode === this.current) return;
            router.navigate(MODES[mode].home);
        }
    };

    document.addEventListener('click', e => {
        const btn = e.target.closest('.mode-switch-btn');
        if (btn) { e.preventDefault(); appMode.switchTo(btn.dataset.mode); }
        const home = e.target.closest('[data-mode-home]');
        if (home) { e.preventDefault(); router.navigate(MODES[appMode.current || appMode.saved()].home); }
    });

    window.appMode = appMode;
})();
