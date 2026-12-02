// Captures a real screenshot of the app's Results page, filled with sample data,
// for the landing page's app preview (assets/img/app-results.jpg).
// Run after visual changes to the app:  node scripts/capture-app-screenshot.js
// Uses the same local server and cached CDN scripts as the Playwright tests.
const { chromium } = require('@playwright/test');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { CDN_FILES, CACHE_DIR } = require('../tests/cdn-files');
const globalSetup = require('../tests/global-setup');

const PORT = 4174;
const OUT = path.join(__dirname, '..', 'assets', 'img', 'app-results.jpg');

// Obviously sample names and times. NT = no time.
const HEADERS = ['Sample Header 1', 'Sample Header 2', 'Sample Header 3', 'Sample Header 4', 'Sample Header 5'];
const HEELERS = ['Sample Heeler 1', 'Sample Heeler 2', 'Sample Heeler 3', 'Sample Heeler 4', 'Sample Heeler 5'];
const NT = 999999;
const TIMES = [7.42, 9.81, NT, 6.95, 8.33, 11.2, 7.88, NT, 8.67, 10.04,
               6.51, NT, 9.12, 7.29, 12.6, 8.05, 7.73, 9.48, NT, 6.88,
               10.9, 8.21, 7.56, NT, 9.37];

(async () => {
    await globalSetup();
    const server = spawn(process.execPath, [path.join(__dirname, '..', 'tests', 'server.js')], {
        env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore',
    });
    try {
        for (let i = 0; i < 50; i++) {
            try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
        }
        const browser = await chromium.launch();
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, serviceWorkers: 'block' });
        for (const { match, file } of CDN_FILES) {
            const body = fs.readFileSync(path.join(CACHE_DIR, file), 'utf8');
            await page.route(match, (route) => route.fulfill({ body, contentType: 'application/javascript' }));
        }
        await page.goto(`http://localhost:${PORT}/app/#results`);
        await page.waitForFunction(() => window.router && window.router.currentPage === 'results');
        const eventId = await page.evaluate(async ({ HEADERS, HEELERS, TIMES, NT }) => {
            const add = (name, position) => window.dbHelpers.addRoper({ name, position, skillLevel: 5 });
            const h = []; for (const n of HEADERS) h.push(await add(n, 'header'));
            const e = []; for (const n of HEELERS) e.push(await add(n, 'heeler'));
            const id = await window.dbHelpers.createEvent({
                name: 'Saturday Round Robin (sample)', date: window.app.getTodayDate(),
                roperIds: [...h, ...e],
                pairings: window.app.generateRoundRobinPairings(h.map((id) => ({ id })), e.map((id) => ({ id }))),
            });
            const runs = (await window.dbHelpers.getRunsByEvent(id)).sort((a, b) => a.id - b.id);
            for (let i = 0; i < runs.length; i++) {
                await window.dbHelpers.recordRunTime(runs[i].id, {
                    rawTime: TIMES[i] === NT ? null : TIMES[i], finalTime: TIMES[i], penalties: [],
                });
            }
            return id;
        }, { HEADERS, HEELERS, TIMES, NT });
        await page.reload();
        await page.waitForFunction(() => window.router && window.router.currentPage === 'results');
        await page.locator('#results-event-select').selectOption(String(eventId));
        await page.locator('#results-container table').first().waitFor();
        await page.waitForTimeout(300);
        await page.screenshot({ path: OUT, type: 'jpeg', quality: 82 });
        await browser.close();
        console.log('Saved', OUT);
    } finally {
        server.kill();
    }
})();
