// Tiny static server for the app (no dependencies). Only needed if you host it yourself
// instead of GitHub Pages.
//   node server.js                    -> http://localhost:8086
//   PORT=443 CERT=cert.pem KEY=key.pem node server.js   -> https on port 443
// Offline mode (service worker) only works over https, or on http://localhost.
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, 'docs');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function handler(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || file.endsWith('sw.js') ? 'no-cache' : 'max-age=3600' });
    res.end(data);
  });
}
const port = Number(process.env.PORT) || 8086;
const server = process.env.CERT && process.env.KEY
  ? https.createServer({ cert: fs.readFileSync(process.env.CERT), key: fs.readFileSync(process.env.KEY) }, handler)
  : http.createServer(handler);
server.listen(port, () => console.log(`Spin Match on ${process.env.CERT ? 'https' : 'http'}://localhost:${port}/`));
