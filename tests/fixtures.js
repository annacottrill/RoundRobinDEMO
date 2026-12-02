// Use this `test` instead of the one from @playwright/test.
// It serves the CDN scripts from tests/.cache (filled by global-setup.js) and fails
// the test on any uncaught page error.
const base = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { CDN_FILES, CACHE_DIR } = require('./cdn-files');

const cached = CDN_FILES.map((f) => ({ ...f, body: fs.readFileSync(path.join(CACHE_DIR, f.file), 'utf8') }));

const test = base.test.extend({
    context: async ({ context }, use) => {
        for (const { match, body } of cached) {
            await context.route(match, (route) =>
                route.fulfill({ status: 200, contentType: 'application/javascript', body })
            );
        }
        await use(context);
    },
    page: async ({ page }, use) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));
        await use(page);
        base.expect(errors, 'uncaught errors in the page').toEqual([]);
    },
});

module.exports = { test, expect: base.expect };
