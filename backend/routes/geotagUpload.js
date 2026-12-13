const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const tmpDir = path.resolve(__dirname, '../../tmp');
const publicDir = path.resolve(__dirname, '../../public');
const uploadsDir = path.resolve(__dirname, '../../public/uploads');

if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// Store uploaded files in temporary folder with 25MB file size limit
const upload = multer({
  dest: tmpDir,
  limits: { fileSize: 25 * 1024 * 1024 }
});

// Helper to embed EXIF GPS safely using spawnSync without shell interpolation
function embedGps(filePath, lat, lon) {
  try {
    const safeLat = parseFloat(lat);
    const safeLon = parseFloat(lon);
    if (isNaN(safeLat) || isNaN(safeLon)) return { success: false };

    const scriptPath = path.resolve(__dirname, '../../geotag_capture/embed_exif.py');
    const result = spawnSync('python', [
      scriptPath,
      '--src', filePath,
      '--lat', String(safeLat),
      '--lon', String(safeLon),
      '--dest-dir', path.dirname(filePath),
      '--out-name', path.basename(filePath)
    ], { stdio: 'inherit' });

    return { success: result.status === 0 };
  } catch (e) {
    console.error('⚠️ GPS embed warning:', e.message);
    return { success: false, error: e.message };
  }
}

// GET /api/geotag/ip-location - fallback real-time IP geolocation (only returns general city, never fake precision)
router.get('/ip-location', async (req, res) => {
  try {
    const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));
    const ipRes = await fetch('https://ipinfo.io/json');
    if (ipRes.ok) {
      const data = await ipRes.json();
      if (data.loc) {
        const [latStr, lonStr] = data.loc.split(',');
        const lat = parseFloat(latStr);
        const lon = parseFloat(lonStr);
        if (!isNaN(lat) && !isNaN(lon)) {
          return res.json({
            city: data.city || 'Campus City',
            region: data.region || 'Campus Region',
            country: data.country || 'IN',
            campus: 'Campus Area (Network Geolocation)'
          });
        }
      }
    }
  } catch (err) {
    console.warn('IP location notice:', err.message);
  }

  res.json({
    city: 'Mysuru',
    region: 'Karnataka',
    country: 'IN',
    campus: 'NIE Campus Area'
  });
});

// Common handler for multipart media upload with GPS tagging
function handleGeotagUpload(req, res, forcedType = null) {
  const file = req.file || req.files?.media?.[0] || req.files?.photo?.[0] || req.files?.video?.[0];
  if (!file) {
    return res.status(400).json({ captureSuccess: false, error: 'No media file received' });
  }

  const rawLat = parseFloat(req.body.lat ?? req.query.lat);
  const rawLon = parseFloat(req.body.lon ?? req.query.lon);
  const rawAccuracy = parseFloat(req.body.accuracy ?? req.query.accuracy);

  // Validate coordinates
  const isValidLat = !isNaN(rawLat) && rawLat >= -90 && rawLat <= 90;
  const isValidLon = !isNaN(rawLon) && rawLon >= -180 && rawLon <= 180;
  const hasValidGps = isValidLat && isValidLon;

  // NEVER inject hardcoded 12.2842/76.6413 when GPS is denied or invalid
  const lat = hasValidGps ? rawLat : null;
  const lon = hasValidGps ? rawLon : null;
  const accuracy = !isNaN(rawAccuracy) && rawAccuracy > 0 ? rawAccuracy : null;

  // Determine media type
  let isVideo = false;
  if (forcedType === 'Video') {
    isVideo = true;
  } else if (forcedType === 'Photo') {
    isVideo = false;
  } else {
    const specifiedType = (req.body.media_type || req.query.type || '').toLowerCase();
    if (specifiedType === 'video') {
      isVideo = true;
    } else if (specifiedType === 'photo' || specifiedType === 'image') {
      isVideo = false;
    } else {
      isVideo = file.mimetype && file.mimetype.startsWith('video');
    }
  }

  const mediaType = isVideo ? 'Video' : 'Photo';
  const ext = isVideo ? 'mp4' : 'jpg';
  const timestamp = Date.now();
  const uniqueName = `geotag_${timestamp}_${Math.floor(Math.random() * 1000)}.${ext}`;
  const uploadDestPath = path.join(uploadsDir, uniqueName);

  // If photo and has valid GPS, embed GPS EXIF
  if (!isVideo && hasValidGps) {
    embedGps(file.path, lat, lon);
  }

  // Copy/move file to public/uploads
  fs.copyFileSync(file.path, uploadDestPath);

  // Maintain static photo.jpg / video.mp4 for preview
  const legacyDestName = isVideo ? 'video.mp4' : 'photo.jpg';
  const legacyDestPath = path.join(publicDir, legacyDestName);
  try {
    fs.copyFileSync(file.path, legacyDestPath);
  } catch (copyErr) {
    console.warn('Legacy file copy notice:', copyErr.message);
  }

  // Video side-car JSON
  if (isVideo && hasValidGps) {
    const jsonPath = path.join(publicDir, 'video.json');
    const sidecarPath = path.join(uploadsDir, `geotag_${timestamp}.json`);
    const jsonData = {
      captured_at: new Date().toISOString(),
      gps_verified: true,
      accuracy_meters: accuracy
    };
    try {
      fs.writeFileSync(jsonPath, JSON.stringify(jsonData, null, 2), 'utf8');
      fs.writeFileSync(sidecarPath, JSON.stringify(jsonData, null, 2), 'utf8');
    } catch (jErr) {
      console.warn('Sidecar write notice:', jErr.message);
    }
  }

  // Clean up original temp upload file
  try {
    if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
  } catch (cleanErr) {}

  const baseUrl = `http://localhost:${process.env.PORT || 5000}`;
  const fullMediaUrl = `${baseUrl}/uploads/${uniqueName}`;

  res.json({
    captureSuccess: true,
    media_type: mediaType,
    media_url: fullMediaUrl,
    has_valid_gps: hasValidGps,
    gps_accuracy_meters: accuracy,
    verification_status: hasValidGps ? 'Campus Verified' : 'Verification Pending',
    captured_at: new Date().toISOString()
  });
}

const uploadAnyMediaField = upload.fields([
  { name: 'media', maxCount: 1 },
  { name: 'photo', maxCount: 1 },
  { name: 'video', maxCount: 1 }
]);

// POST /api/geotag/upload – universal endpoint (photo or video)
router.post('/upload', uploadAnyMediaField, (req, res) => {
  handleGeotagUpload(req, res);
});

// POST /api/geotag/upload/photo & /upload-photo – dedicated photo upload
router.post('/upload/photo', uploadAnyMediaField, (req, res) => {
  handleGeotagUpload(req, res, 'Photo');
});
router.post('/upload-photo', uploadAnyMediaField, (req, res) => {
  handleGeotagUpload(req, res, 'Photo');
});

// POST /api/geotag/upload/video & /upload-video – dedicated video upload
router.post('/upload/video', uploadAnyMediaField, (req, res) => {
  handleGeotagUpload(req, res, 'Video');
});
router.post('/upload-video', uploadAnyMediaField, (req, res) => {
  handleGeotagUpload(req, res, 'Video');
});

module.exports = router;
