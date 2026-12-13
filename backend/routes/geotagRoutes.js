const express = require('express');
const router = express.Router();
const { spawnSync } = require('child_process');
const path = require('path');

// Whitelisted modes for capture
const ALLOWED_MODES = new Set(['photo', 'video', 'both']);

// Helper to run the Python capture script safely using spawnSync without shell interpolation
function runCapture(mode = 'both') {
  try {
    const safeMode = ALLOWED_MODES.has(mode) ? mode : 'both';
    console.log(`🚀 Running safe geotag capture (mode=${safeMode})...`);

    const scriptPath = path.resolve(__dirname, '../../geotag_capture/capture.py');
    const outDir = path.resolve(__dirname, '../../public');

    // Use spawnSync with arguments array to completely prevent command injection
    const result = spawnSync('python', [
      scriptPath,
      '--mode', safeMode,
      '--duration', '5',
      '--output-dir', outDir
    ], { stdio: 'inherit' });

    if (result.error) {
      throw result.error;
    }
    return { success: result.status === 0 };
  } catch (e) {
    console.error(`⚠️ Capture step failed (${mode}) – proceeding with existing assets.`, e.message);
    return { success: false, error: e.message };
  }
}

// GET /api/geotag/capture/photo – triggers photo capture only
router.get('/capture/photo', (req, res) => {
  const result = runCapture('photo');
  const baseUrl = `http://localhost:${process.env.PORT || 5000}`;
  const payload = {
    media_type: 'Photo',
    photo: `${baseUrl}/photo.jpg`,
    coords: `${baseUrl}/video.json`,
    captureSuccess: result.success,
    captureError: result.error || null,
  };
  res.json(payload);
});

// GET /api/geotag/capture/video – triggers video capture only
router.get('/capture/video', (req, res) => {
  const result = runCapture('video');
  const baseUrl = `http://localhost:${process.env.PORT || 5000}`;
  const payload = {
    media_type: 'Video',
    video: `${baseUrl}/video.mp4`,
    coords: `${baseUrl}/video.json`,
    captureSuccess: result.success,
    captureError: result.error || null,
  };
  res.json(payload);
});

// GET /api/geotag/capture – triggers capture with optional ?mode=photo|video|both
router.get('/capture', (req, res) => {
  const rawMode = String(req.query.mode || 'both').toLowerCase();
  const safeMode = ALLOWED_MODES.has(rawMode) ? rawMode : 'both';
  const result = runCapture(safeMode);
  const baseUrl = `http://localhost:${process.env.PORT || 5000}`;
  const payload = {
    photo: `${baseUrl}/photo.jpg`,
    video: `${baseUrl}/video.mp4`,
    coords: `${baseUrl}/video.json`,
    captureSuccess: result.success,
    captureError: result.error || null,
    mode: safeMode,
  };
  res.json(payload);
});

module.exports = router;
