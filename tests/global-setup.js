// Downloads the app's CDN scripts once so tests don't depend on (or hammer) the network.
// tests/fixtures.js then serves these local copies to every page.
const fs = require('fs');
const path = require('path');
const { CDN_FILES, CACHE_DIR } = require('./cdn-files');

module.exports = async () => {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    for (const { url, file } of CDN_FILES) {
        const dest = path.join(CACHE_DIR, file);
        if (fs.existsSync(dest)) continue;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status}`);
        fs.writeFileSync(dest, await res.text());
    }
};
