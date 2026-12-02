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
- App brand colors are Tailwind classes `brand-petrol`, `brand-teal`, `brand-teal-dark`, `brand-pale`, `brand-white`, `brand-copper`, defined in `tailwind.config` near the top of `app/index.html`. Blue still marks headers and green marks heelers on purpose, so don't rebrand those. Copper is too low-contrast for normal-size text; use it for accents or large bold text only.
- `sw.js` stays at the site root so it covers both. If you add or move app files, update `ASSETS_TO_CACHE` and bump `CACHE_NAME`.
- The landing page redirects installed apps (older installs open `/`) and old `/#page` bookmarks into `/app/`.
- Landing page copy comes from the approved brief (`round-robin-handoff/IMPLEMENTATION.md`, approved 2026-12-01). Don't rewrite it; flag conflicts instead.
- Landing page section ids (`#how-it-works`, `#features`, `#pricing`, `#about`, `#faq`) must never match an app route name, or the redirect script will send visitors into the app.
- The logo (`assets/logo-horizontal.svg`) has dark lettering, so on dark backgrounds it sits in a light `.logo-bubble`. Use the file as supplied.
- Copper buttons: large CTAs (>= 19px bold) use `--brand-copper`; small buttons and hovers use `--brand-copper-accessible` (#9E5A39). Owner-approved 2026-12-01.
- Anything marked `data-placeholder` (or `MERGE BLOCKER`) is development-only. See `plans/MARKETING_SITE_LAUNCH.md` before merging.
- After visual changes to the app, regenerate the landing page screenshot: `node scripts/capture-app-screenshot.js`.

## Other Notes

Add any other development reminders or notes here as needed.
