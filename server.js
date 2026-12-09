// Minimal static file server for local preview.
// The File System Access API needs a secure context (https or localhost),
// so the app cannot simply be opened from a file:// URL.
//
// It listens on the loopback interface only, never serves dotfiles (such
// as .git) and never serves anything outside this folder.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8420;
const HOST = process.env.HOST || '127.0.0.1';
const ROOT_DIRECTORY = __dirname;

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(message);
}

// Maps a request URL to a file inside ROOT_DIRECTORY, or returns null when
// the path is malformed, hidden or outside it.
function resolveRequestPath(requestUrl) {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(requestUrl, 'http://localhost').pathname);
  } catch {
    return null;
  }
  if (urlPath.endsWith('/')) urlPath += 'index.html';

  const filePath = path.resolve(ROOT_DIRECTORY, `.${urlPath}`);
  const relativePath = path.relative(ROOT_DIRECTORY, filePath);
  const isOutsideRoot = relativePath.startsWith('..') || path.isAbsolute(relativePath);
  const isHidden = relativePath.split(path.sep).some((segment) => segment.startsWith('.'));
  return isOutsideRoot || isHidden ? null : filePath;
}

const server = http.createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendText(response, 405, 'Method not allowed');
    return;
  }

  const filePath = resolveRequestPath(request.url);
  if (!filePath) {
    sendText(response, 404, 'Not found');
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      sendText(response, 404, 'Not found');
      return;
    }
    response.writeHead(200, {
      'Content-Type': CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(request.method === 'HEAD' ? undefined : data);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Notd running at http://localhost:${PORT}`);
});
