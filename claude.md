# Development Notes

## Cache-Busting for JavaScript Updates

**IMPORTANT:** Whenever you make changes to JavaScript files, you MUST update the version number in `app/index.html` to force browsers to reload the new files.

### Steps:

1. Make your JavaScript changes
2. Open `app/index.html` (the script tags near the bottom, around line 1650)
3. Update the version number in all script tags:
   ```html
   <!-- Change from -->
   <script src="/app/js/db.js?v=20260201"></script>

   <!-- To (increment the date or add a counter) -->
   <script src="/app/js/db.js?v=20260202"></script>
   ```
4. Update ALL script tags with the same new version number
5. Commit and deploy

### Why?

Mobile browsers (especially Chrome on mobile) aggressively cache JavaScript files. Without updating the version parameter, users may not see your changes even after clearing their cache.

### Quick Reference:

Current version format: `?v=YYYYMMDD` or `?v=YYYYMMDD-X` (where X is a counter for same-day updates)

Example versions:
- `?v=20260201` - First deploy on Feb 1, 2026
- `?v=20260201-2` - Second deploy on Feb 1, 2026
- `?v=20260202` - First deploy on Feb 2, 2026

---

## Site Layout

- `/` is the marketing landing page (`index.html`). Brand colors are CSS variables in its `:root` block; the product name is marked with `BRAND` comments.
- `/app/` is the app itself (`app/index.html`, `app/js/`). Use absolute `/app/...` paths for its assets so `/app` without a trailing slash still works.
- App design tokens: brand colors are CSS variables in the `:root` block of `app/index.html` (stored as RGB channels). Tailwind's `brand-petrol`, `brand-teal`, `brand-teal-dark`, `brand-pale`, `brand-white`, `brand-copper` and `brand-border` classes read them, so change colors in `:root` only and never hardcode hex values in markup.
- App typography: `font-heading` (Asap Condensed, self-hosted in `/assets/fonts/`) for prominent page headings only. Navigation, body, forms, tables and scoring data stay in the system font.
- App color rules: green, red and amber are for meaningful states only (completed, errors, warnings, offline). Blue still marks headers and green marks heelers on purpose. Copper sparingly, for accents only: it is too low-contrast for normal-size text.
- The header page name comes from the selected sidebar link's label (`router.showPage`), so renaming a nav item renames the header too.
- Shared UI components are `rr-*` classes in the `<style type="text/tailwindcss">` block of `app/index.html` (cards, inputs, buttons, badges, tabs, segmented controls, roper lists, tables, dialogs). Reuse them when restyling a page instead of repeating utility lists.
- Dialogs: open with `app.openDialog(modal, { initialFocus, onEscape })` and close with `app.closeDialog(modal)` (focus moves in, Tab stays inside, Escape closes, focus returns). `app.confirm(message, title, { confirmLabel, cancelLabel, destructive })` uses the same helper.
- Escape user-entered text (roper and event names) with `app.escapeHtml` before putting it in HTML.
- Record Runs (`app/js/pages/record.js`): after the first render only changed cards are redrawn (`refreshRuns`); "Up next" and "Unsaved" are toggled, not redrawn. Unsaved entries live in memory (`draftStore`), never in the database. Keep the input ids (`raw-time-`, `penalty-<i>-`, `points-`, `header-points-`, `heeler-points-`) because tests and the scoring functions use them.
- Navigating to a page with an event pre-selected: use `app.navigateAndSelect(page, selectId, eventId)`, never a setTimeout. Pages load once per visit (each page script's `pageload` listener); don't add direct loader calls in the router.
- Page scripts share one global scope: never reuse a top-level `const`/`let` name across `app/js/pages/*.js` (it stops the second script from loading).
- `sw.js` stays at the site root so it covers both. If you add or move app files, update `ASSETS_TO_CACHE` and bump `CACHE_NAME`.
- The landing page redirects installed apps (older installs open `/`) and old `/#page` bookmarks into `/app/`.

## Other Notes

Add any other development reminders or notes here as needed.
