# Marketing site: blockers before merge

Branch `marketing-site` (branched from `landing-page`). Built from the approved brief
(`round-robin-handoff/IMPLEMENTATION.md`, approved 2026-12-01).

**Do not merge or open a PR until every merge blocker below is done.** Merging to `main` publishes
to roundrobingenerator.netlify.app.

## Merge blockers (placeholders in the page)

- [ ] **Hero photo**: permission-cleared arena photo. Replace the `.hero-media` placeholder in `index.html`
      (instructions in the CSS comment above `.hero`). Save as `assets/img/hero.jpg`, sized/compressed for web.
- [ ] **Founder photo**: replace the `.founder-photo` placeholder (instructions in the CSS comment).
- [ ] **Demo**: `/demo/` is a "coming soon" placeholder. Build the isolated demo (separate iteration).
- [ ] **Footer links**: Contact, Privacy and Terms point to `#`. Need the real support address and published policies.
- [ ] **FAQ "What if I need help?"**: says "contact us directly" but there is no contact method yet.

## Copy that is not true yet (approved wording, depends on later work)

- [ ] Pricing (first event free, $20 per event) is not enforced. All "Start" CTAs go straight to `/app/`.
      Billing is the next iteration.
- [ ] FAQ "Do I need internet at the arena?" mentions "authorized your event", which assumes the billing flow.
- [ ] FAQ "Can I try it before running a real event?" assumes the demo exists and is isolated from real data.

## Follow-ups (not blockers)

- [ ] Returning users: the approved nav has no "Open the app" link. Start Free takes them into the app,
      but the label doesn't say so. Owner to revisit after v1.
- [ ] Dark-background logo variant. Until then the logo sits in a light bubble on the dark header.
- [ ] Fonts: Asap Condensed + Inter are a baseline; owner may pick different matching fonts later.
- [ ] Re-capture the app screenshot after any app visual changes (`node scripts/capture-app-screenshot.js`).
- [ ] PWA icon images in `icons/` are still missing (pre-existing).
- [ ] Domain move to roundrobinroping.com: saved data is per-address in the browser, so existing users'
      ropers/events will not automatically appear on the new domain. Needs a migration/export-import
      plan before customers are moved.

## Decisions recorded

- Dark header kept (as in the mockup); logo sits in a light cool-white bubble.
- Copper: large CTAs use brand Copper #B86A44 (4.05:1 with white, AA for large bold text); small nav
  button and hovers use #9E5A39 (5.28:1). Approved 2026-12-01.
- Founder caption "Anna | Founder & Software Engineer" approved.
- Fonts self-hosted (no requests to Google), OFL licenses in `assets/fonts/`.
