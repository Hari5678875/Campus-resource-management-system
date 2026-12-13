const http = require('http');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Server configuration
const PORT = 5000; // backend runs on 5000
const PUBLIC_DIR = path.join(__dirname, 'public');

// Helper to run the Python capture script (mode: 'photo', 'video', or 'both')
function runCapture(mode = 'both') {
  try {
    console.log(`🚀 Running geotag capture (mode=${mode})...`);
    execSync(`python "geotag_capture\\capture.py" --mode ${mode} --duration 5 --output-dir public`, { stdio: 'inherit' });
    return { success: true };
  } catch (e) {
    console.error(`⚠️ Capture step failed (${mode}) – proceeding with existing assets.`);
    return { success: false, error: e.message };
  }
}

// MIME types for static files
const mimeTypes = {
  '.html': 'text/html',
  '.js'  : 'application/javascript',
  '.css' : 'text/css',
  '.json': 'application/json',
  '.png' : 'image/png',
  '.jpg' : 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4' : 'video/mp4',
};

const server = http.createServer((req, res) => {
  // Enable simple CORS for the front‑end on a different port
  res.setHeader('Access-Control-Allow-Origin', '*');

  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(url.pathname);

  // Separate photo capture endpoint
  if (pathname === '/capture/photo' || pathname === '/share/photo') {
    const result = runCapture('photo');
    const payload = {
      media_type: 'Photo',
      photo: `http://localhost:${PORT}/photo.jpg`,
      coords: `http://localhost:${PORT}/video.json`,
      captureSuccess: result.success,
      captureError: result.error || null,
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(payload));
  }

  // Separate video capture endpoint
  if (pathname === '/capture/video' || pathname === '/share/video') {
    const result = runCapture('video');
    const payload = {
      media_type: 'Video',
      video: `http://localhost:${PORT}/video.mp4`,
      coords: `http://localhost:${PORT}/video.json`,
      captureSuccess: result.success,
      captureError: result.error || null,
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(payload));
  }

  // /share or /capture endpoint – trigger both captures
  if (pathname === '/share' || pathname === '/capture') {
    const result = runCapture('both');
    const payload = {
      photo: `http://localhost:${PORT}/photo.jpg`,
      video: `http://localhost:${PORT}/video.mp4`,
      coords: `http://localhost:${PORT}/video.json`,
      captureSuccess: result.success,
      captureError: result.error || null,
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(payload));
  }

  // Serve static assets (photo, video, json, etc.)
  let reqPath = pathname;
  if (reqPath === '/' ) reqPath = '/index.html';
  const filePath = path.join(PUBLIC_DIR, reqPath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404);
      return res.end('Not Found');
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = mimeTypes[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, () => {
  console.log(`🚀 backend server listening at http://localhost:${PORT}`);
});
