const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const mysql = require('mysql2/promise');
const db = require('./config/db');
const initializeDatabase = require('./config/initDb');

const app = express();

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve static assets (photo, video, JSON, uploads) from the top‑level public folder
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/uploads', express.static(path.join(__dirname, '..', 'public', 'uploads')));

// Import routes
const userRoutes = require('./routes/userRoutes');
const resourceRoutes = require('./routes/resourceRoutes');
const requestRoutes = require('./routes/requestRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const ratingRoutes = require('./routes/ratingRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const wantedItemRoutes = require('./routes/wantedItemRoutes');
const reportRoutes = require('./routes/reportRoutes');
const mediaRoutes = require('./routes/mediaRoutes');
const geotagRoutes = require('./routes/geotagRoutes'); // optional old capture endpoint
const geotagUpload = require('./routes/geotagUpload'); // new upload endpoint
const sustainabilityRoutes = require('./routes/sustainabilityRoutes'); // campus sustainability analytics
const { startReverificationScheduler } = require('./services/reverificationScheduler');

// API routes
app.use('/api/users', userRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/ratings', ratingRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/wanted-items', wantedItemRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/geotag', geotagRoutes); // keep existing capture endpoint if needed
app.use('/api/geotag', geotagUpload); // expose upload endpoint under same prefix
app.use('/api/sustainability', sustainabilityRoutes);

// Home route
app.get('/', (req, res) => {
  res.json({
    name: 'Campus Resource Sharing and Reuse Platform API',
    status: 'Online',
    endpoints: [
      '/api/users',
      '/api/resources',
      '/api/requests',
      '/api/transactions',
      '/api/ratings',
      '/api/notifications',
      '/api/wanted-items',
      '/api/reports',
      '/api/media',
      '/api/geotag'
    ]
  });
});

// Database health check
app.get('/api/health', async (req, res) => {
  try {
    const connection = await db.getConnection();
    await connection.ping();
    connection.release();
    res.json({ server: 'Running', database: 'Connected', databaseName: process.env.DB_NAME || 'campus_resource_sharing' });
  } catch (error) {
    res.status(500).json({ server: 'Running', database: 'Connection failed', error: error.message });
  }
});

// Start server
async function startServer() {
  const PORT = process.env.PORT || 5000;
  try {
    console.log(`Connecting to MySQL host: ${process.env.DB_HOST || 'localhost'}...`);
    const rootConnection = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD
    });
    const dbName = process.env.DB_NAME || 'campus_resource_sharing';
    await rootConnection.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\``);
    await rootConnection.end();
    await db.query('SELECT 1');
    console.log('MySQL database connected successfully!');
    await initializeDatabase();
    startReverificationScheduler();
  } catch (error) {
    console.error('Database connection notice:', error.message);
    console.warn('Starting Express server anyway; endpoints can respond once MySQL is online.');
  }
  app.listen(PORT, () => {
    console.log('=======================================================');
    console.log(' Campus Resource Sharing & Reuse API is running!');
    console.log(` URL: http://localhost:${PORT}`);
    console.log(` Health Check: http://localhost:${PORT}/api/health`);
    console.log('=======================================================');
  });
}

startServer();

module.exports = app;
