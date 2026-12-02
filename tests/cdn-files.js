const path = require('path');

// Keep in sync with the <script> tags at the top of index.html.
const CDN_FILES = [
    // cdn.tailwindcss.com serves a tiny loader that pulls in the versioned build; pin the build.
    { match: /^https:\/\/cdn\.tailwindcss\.com\//, url: 'https://cdn.tailwindcss.com/3.4.17', file: 'tailwind-3.4.17.js' },
    { match: /^https:\/\/unpkg\.com\/dexie@3\.2\.4\//, url: 'https://unpkg.com/dexie@3.2.4/dist/dexie.js', file: 'dexie-3.2.4.js' },
];

const CACHE_DIR = path.join(__dirname, '.cache');

module.exports = { CDN_FILES, CACHE_DIR };
