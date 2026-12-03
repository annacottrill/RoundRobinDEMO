// Minimal zero-dependency static file server for the Playwright suite.
// (python's http.server has a 5-connection backlog and drops requests under parallel tests.)
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 4173;
const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8',
};

http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const urlPath = decodeURIComponent(url.pathname);
    let filePath = path.join(ROOT, urlPath);
    if (!filePath.startsWith(ROOT)) {
        res.writeHead(403).end();
        return;
    }
    // Like Netlify: folders serve their index.html, and "/app" redirects to "/app/".
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        if (!urlPath.endsWith('/')) {
            res.writeHead(301, { Location: urlPath + '/' + url.search }).end();
            return;
        }
        filePath = path.join(filePath, 'index.html');
    }
    fs.readFile(filePath, (err, data) => {
        if (err) {
            res.writeHead(404).end('Not found');
            return;
        }
        res.writeHead(200, {
            'Content-Type': TYPES[path.extname(filePath)] || 'application/octet-stream',
            'Cache-Control': 'no-store',
        });
        res.end(data);
    });
}).listen(PORT, () => console.log(`Serving ${ROOT} on http://localhost:${PORT}`));
